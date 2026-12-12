import { execFile as execFileCallback } from "node:child_process";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import process from "node:process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createChromiumSmokeCertificatePlan, applyChromiumSmokeCertificatePlan } from "./certificates.mjs";
import { createChromiumSmokeBuildContext } from "./build-context.mjs";
import { createChromiumSmokeRunnerPlan } from "./docker-runner.mjs";
import { sanitizeChromiumSmokeDiagnostic } from "./diagnostic-contract.mjs";

const execFile = promisify(execFileCallback);
const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));
const WORKER_DIRECTORY = resolve(MODULE_DIRECTORY, "../../..");
const REPOSITORY_ROOT = resolve(WORKER_DIRECTORY, "../../..");
const DEFAULT_BASE_IMAGE = "mcr.microsoft.com/playwright:v1.65.0-noble@sha256:9beb546099e11f52d62e505537914870e01a67e0e6b00ae41da4775324e73dbe";

async function createCertificateWorkspace(runId, hostname) {
  const root = await mkdtemp(join(tmpdir(), `public-audit-smoke-v2-certs-${runId}-`));
  const directory = resolve(root, "certificates");
  await mkdir(directory, { mode: 0o700 });
  let owned = true;
  try {
    const plan = createChromiumSmokeCertificatePlan({ runId, hostname, directory });
    await applyChromiumSmokeCertificatePlan(plan, {}, { directoryAlreadyCreated: true });
    return {
      directory,
      async destroy() {
        if (!owned) return;
        owned = false;
        await rm(root, { recursive: true, force: true });
      },
    };
  } catch (error) {
    if (owned) {
      owned = false;
      await rm(root, { recursive: true, force: true });
    }
    throw error;
  }
}

async function resolvePnpmStoreDirectory(repositoryRoot) {
  const { stdout } = await execFile("pnpm", ["store", "path"], { cwd: repositoryRoot, encoding: "utf8", maxBuffer: 4096, shell: false });
  const store = stdout.trim();
  if (!store.startsWith("/") || store.includes("\n")) throw new Error("chromium_smoke_store_path_invalid");
  return store;
}

function toDockerInventory(networks) {
  return networks.map(({ subnets }) => ({ IPAM: { Config: subnets.map((Subnet) => ({ Subnet })) } }));
}

function assertInspection(inspection, resource, runId) {
  if (!inspection || inspection.runId !== runId || inspection.role !== resource.role || inspection.name !== resource.resourceName) throw new Error("chromium_smoke_topology_container_identity_invalid");
  return inspection;
}

function requireTopology(condition, code) {
  if (!condition) throw new Error(`chromium_smoke_topology_${code}`);
}

function expectSafeDiagnostics(output, expected) {
  if (!Array.isArray(output)) throw new Error("chromium_smoke_output_invalid");
  const safeOutput = output.map((entry) => sanitizeChromiumSmokeDiagnostic(entry));
  if (safeOutput.some(({ accepted }) => accepted === false)) return safeOutput;
  const byStage = new Map(safeOutput.map((diagnostic) => {
    return [`${diagnostic.stage}:${diagnostic.code}`, diagnostic];
  }));
  return expected.map(({ stage, code }) => {
    const actual = byStage.get(`${stage}:${code}`);
    if (!actual || actual.accepted !== true) throw new Error("chromium_smoke_observation_failed");
    return actual;
  });
}

function safeFailureStage(stage) {
  if (["certificates", "sentinel", "topology", "browser", "proxy", "fixture", "playwright_bundle", "base_image", "image_build"].includes(stage)) return stage;
  if (stage === "network_allocation") return "topology";
  if (stage === "fixture_start") return "fixture";
  if (stage === "proxy_start") return "proxy";
  return "browser";
}

function abortError() {
  return new Error("chromium_smoke_cancelled");
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError();
}

function currentFixtureIdentity() {
  if (typeof process.getuid !== "function" || typeof process.getgid !== "function") throw new Error("chromium_smoke_fixture_identity_unavailable");
  const identity = { uid: process.getuid(), gid: process.getgid() };
  if (!Number.isSafeInteger(identity.uid) || !Number.isSafeInteger(identity.gid) || identity.uid < 1 || identity.uid > 65534 || identity.gid < 1 || identity.gid > 65534) {
    throw new Error("chromium_smoke_fixture_identity_invalid");
  }
  return identity;
}

async function removeOwned(cli, resource, kind, runId) {
  const name = resource.resourceName;
  const descriptor = { kind, name, resourceName: name, role: resource.role, runId };
  const result = await cli.removeOwnedResource(descriptor);
  if (!result?.removed && !result?.absent) throw new Error("chromium_smoke_cleanup_failed");
  const verification = await cli.verifyResourceAbsent(descriptor);
  if (verification?.absent !== true) throw new Error("chromium_smoke_cleanup_failed");
}

export async function runChromiumSmokeLabV2({
  runId,
  baseImage = DEFAULT_BASE_IMAGE,
  dockerBinary,
  repositoryRoot = REPOSITORY_ROOT,
  workerDirectory = WORKER_DIRECTORY,
  pnpmStoreDirectory,
  signal,
}, dependencies = {}) {
  if (typeof runId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(runId)) throw new TypeError("runId must be UUID v4");
  const id = runId.toLowerCase();
  const hostname = `scan-${id}.example.net`;
  const negativeHostname = `scan-negative-${id}.example.net`;
  const resolvedDockerBinary = dependencies.cli ? dockerBinary : dockerBinary ?? await resolveDockerBinary();
  const cli = dependencies.cli ?? await import("./docker-cli.mjs").then(({ createChromiumSmokeDockerCli }) => createChromiumSmokeDockerCli({ dockerBinary: resolvedDockerBinary, runId: id }));
  const createCertificates = dependencies.createCertificates ?? (() => createCertificateWorkspace(id, hostname));
  const createBuildContext = dependencies.createBuildContext ?? (async () => createChromiumSmokeBuildContext({
    repositoryRoot,
    workerDirectory,
    pnpmStoreDirectory: pnpmStoreDirectory ?? await resolvePnpmStoreDirectory(repositoryRoot),
  }));

  let certificates;
  let context;
  let plan;
  let sentinel;
  let sentinelCreateAttempted = false;
  const sentinelName = `public-audit-smoke-sentinel-${id}`;
  const started = new Set();
  const exited = new Set();
  const diagnostics = [];
  let observationsAccepted = true;
  let accepted = false;
  let stage = "certificates";

  try {
    throwIfAborted(signal);
    certificates = await createCertificates();
    throwIfAborted(signal);
    const fixtureIdentity = currentFixtureIdentity();
    stage = "network_allocation";
    const currentNetworks = await cli.listNetworks();
    throwIfAborted(signal);
    plan = createChromiumSmokeRunnerPlan({
      runId: id,
      baseImage,
      dockerNetworkInventory: toDockerInventory(currentNetworks),
      certificateDirectory: certificates.directory,
      fixtureIdentity,
    });
    context = await createBuildContext();
    throwIfAborted(signal);

    stage = "base_image";
    const baseImageStatus = await cli.verifyBaseImagePresent(baseImage);
    if (baseImageStatus?.present !== true) throw new Error("chromium_smoke_base_image_missing");
    throwIfAborted(signal);
    stage = "sentinel";
    sentinelCreateAttempted = true;
    sentinel = await cli.createSentinel();
    throwIfAborted(signal);
    if (!sentinel?.created || !sentinel.name) throw new Error("chromium_smoke_sentinel_create_failed");

    for (const network of plan.networks) {
      await cli.createNetwork(network);
      throwIfAborted(signal);
    }
    stage = "image_build";
    await cli.build(plan.image, context.root);
    throwIfAborted(signal);
    diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "playwright_bundle", code: "playwright_bundle_verified", accepted: true }));
    diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "certificates", code: "ca_valid", accepted: true }));

    const fixture = plan.resources.find(({ role }) => role === "fixture");
    const proxy = plan.resources.find(({ role }) => role === "proxy");
    const browser = plan.resources.find(({ role }) => role === "browser");
    const imageName = plan.image.imageName;
    stage = "fixture_start";
    await cli.createContainer({
      resource: fixture,
      image: imageName,
      entrypoint: "node",
      command: ["/opt/public-audit-lab-v2/fixture-entrypoint.mjs"],
      environment: {
        DS_LAB_RUN_ID: id,
        DS_LAB_HOSTNAME: hostname,
        DS_LAB_CERTIFICATE_PATH: "/run/public-audit-lab/leaf.pem",
        DS_LAB_PRIVATE_KEY_PATH: "/run/public-audit-lab/leaf.key",
      },
      networkAliases: fixture.networkAliases[plan.names.fixtureNetwork],
      mounts: fixture.mounts,
      certificateDirectory: certificates.directory,
    });
    throwIfAborted(signal);
    const fixtureStart = await cli.startContainer(fixture);
    if (fixtureStart?.started) started.add(fixture.resourceName);
    if (fixtureStart?.state === "exited" || fixtureStart?.state === "dead") exited.add(fixture.resourceName);
    if (!fixtureStart?.started && !["exited", "dead"].includes(fixtureStart?.state)) throw new Error("chromium_smoke_container_start_invalid");
    throwIfAborted(signal);
    let servicesReady = fixtureStart.started === true;
    if (!servicesReady) {
      observationsAccepted = false;
      diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "fixture", code: "fixture_unavailable", accepted: false }));
    }

    if (servicesReady) {
    stage = "proxy_start";
    await cli.createContainer({
      resource: proxy,
      image: imageName,
      entrypoint: "node",
      command: ["/opt/public-audit-lab-v2/proxy-entrypoint.mjs"],
      environment: {
        DS_LAB_RUN_ID: id,
        DS_LAB_FIXTURE_ALIAS: fixture.resourceName,
        DS_LAB_ALLOWED_HOSTS: `${hostname},${negativeHostname}`,
        DS_LAB_FIXTURE_PORT: "8443",
        DS_LAB_PROXY_HOST: proxy.listenHost,
        DS_LAB_PROXY_PORT: "3128",
      },
      networkAliases: proxy.networkAliases[plan.names.browserNetwork],
    });
    throwIfAborted(signal);
    const proxyStart = await cli.startContainer(proxy);
    if (proxyStart?.started) started.add(proxy.resourceName);
    if (proxyStart?.state === "exited" || proxyStart?.state === "dead") exited.add(proxy.resourceName);
    if (!proxyStart?.started && !["exited", "dead"].includes(proxyStart?.state)) throw new Error("chromium_smoke_container_start_invalid");
    throwIfAborted(signal);
    servicesReady = proxyStart.started === true;
    if (!servicesReady) {
      observationsAccepted = false;
      diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "proxy", code: "proxy_unavailable", accepted: false }));
    }
    }
    if (servicesReady) {
    const fixtureConnection = plan.proxyFixtureConnection;
    const fixtureProxyIp = proxy.networkAddresses[fixtureConnection.networkName];
    await cli.connectNetwork(fixtureConnection.networkName, fixtureConnection.containerName, { aliases: fixtureConnection.aliases, ip: fixtureProxyIp });
    throwIfAborted(signal);

    stage = "browser_create";
    await cli.createContainer({
      resource: browser,
      image: imageName,
      entrypoint: "node",
      command: ["/opt/public-audit-lab-v2/browser-entrypoint.mjs"],
      environment: {
        DS_LAB_RUN_ID: id,
        HOME: browser.nssHome,
        NSS_DB: browser.nssDatabase,
        DS_LAB_PROXY_URL: "http://public-audit-smoke-proxy:3128",
        DS_LAB_FIXTURE_ADDRESS: fixture.networkAddresses[plan.names.fixtureNetwork],
      },
      networkAliases: [],
      mounts: browser.mounts,
      certificateDirectory: certificates.directory,
    });
    throwIfAborted(signal);
    stage = "browser_start";
    const browserStart = await cli.startContainer(browser, { attachOutput: true });
    if (browserStart?.started) started.add(browser.resourceName);
    if (browserStart?.state === "exited" || browserStart?.state === "dead") exited.add(browser.resourceName);
    throwIfAborted(signal);
    stage = "browser_wait";
    const exit = await cli.waitContainer(browser, { signal });
    if (exit?.state === "exited" || exit?.state === "dead") exited.add(browser.resourceName);
    throwIfAborted(signal);
    stage = "browser_output";
    const rawBrowserOutput = await cli.readContainerOutput(browser);
    diagnostics.push(...rawBrowserOutput.map((entry) => sanitizeChromiumSmokeDiagnostic(entry)));
    const outputFailureCodes = new Map([
      ["chromium_smoke_docker_browser_start_output_empty", "browser_output_empty"],
      ["chromium_smoke_docker_browser_start_output_json_invalid", "browser_output_json_invalid"],
      ["chromium_smoke_docker_browser_start_output_schema_invalid", "browser_diagnostic_schema_invalid"],
    ]);
    const classifiedOutputFailure = outputFailureCodes.get(browserStart?.outputFailureCode);
    if (classifiedOutputFailure) {
      diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "browser", code: classifiedOutputFailure, accepted: false }));
    }
    if (exit?.exitCode !== 0 || exit.state !== "exited") {
      diagnostics.push(sanitizeChromiumSmokeDiagnostic({
        stage: "browser", code: "browser_process_failed", accepted: false,
        processOutcome: browserStart?.processOutcome ?? exit?.processOutcome ?? { oomKilled: false, runtimeErrorPresent: false, exitCodeClass: "unavailable", stderrClass: "unavailable" },
      }));
    }
    const observed = classifiedOutputFailure || exit?.exitCode !== 0 || exit.state !== "exited" ? [] : expectSafeDiagnostics(rawBrowserOutput, [
      { stage: "proxy", code: "proxy_ready" },
      { stage: "fixture", code: "fixture_ready" },
      { stage: "tls_positive", code: "redirect_302_final_200" },
      { stage: "capture_bridge", code: "capture_checkpoint_produced" },
      { stage: "tls_untrusted", code: "tls_untrusted_ca" },
      { stage: "tls_san", code: "tls_hostname_mismatch" },
      { stage: "proxy", code: "proxy_denied" },
      { stage: "egress", code: "egress_blocked" },
    ]);
    observationsAccepted = !classifiedOutputFailure && exit?.exitCode === 0 && exit.state === "exited" &&
      observed.every(({ accepted: observedAccepted }) => observedAccepted === true);
    }

    if (servicesReady && observationsAccepted) {
    stage = "topology";
    for (const network of plan.networks) {
      const inspected = await cli.inspectResource("network", network.name);
      const expectedRole = network.name === plan.names.fixtureNetwork ? "fixture-network" : "browser-network";
      requireTopology(inspected && inspected.internal === true && inspected.runId === id && inspected.role === expectedRole && inspected.name === network.name, "network_plan_invalid");
    }
    const inspectedFixture = assertInspection(await cli.inspectResource("container", fixture.resourceName), fixture, id);
    const inspectedProxy = assertInspection(await cli.inspectResource("container", proxy.resourceName), proxy, id);
    const inspectedBrowser = assertInspection(await cli.inspectResource("container", browser.resourceName), browser, id);
    requireTopology(Object.keys(inspectedFixture.networks).join() === plan.names.fixtureNetwork, "fixture_membership_invalid");
    requireTopology(Object.keys(inspectedProxy.networks).sort().join() === [plan.names.browserNetwork, plan.names.fixtureNetwork].sort().join(), "proxy_membership_invalid");
    requireTopology(inspectedProxy.networks[plan.names.browserNetwork]?.ipAddress === proxy.listenHost, "proxy_bind_invalid");
    requireTopology(Object.keys(inspectedBrowser.networks).join() === plan.names.browserNetwork, "browser_membership_invalid");
    requireTopology(![inspectedFixture, inspectedProxy, inspectedBrowser].some(({ publishedPorts }) => publishedPorts !== 0), "published_ports_detected");
    requireTopology(inspectedFixture.state === "running" && inspectedProxy.state === "running" && inspectedBrowser.state === "exited", "container_lifecycle_invalid");
    const inspectedImage = await cli.inspectResource("image", imageName);
    requireTopology(inspectedImage && inspectedImage.runId === id && inspectedImage.role === "image-v2" && inspectedImage.name === imageName, "image_ownership_invalid");
    diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "topology", code: "topology_valid", accepted: true }));
    }

    stage = "sentinel";
    const sentinelInspection = await cli.inspectSentinelById(sentinel.id);
    if (!sentinelInspection?.sentinel || sentinelInspection.id !== sentinel.id) throw new Error("chromium_smoke_sentinel_not_present");
    diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "sentinel", code: "sentinel_survived", accepted: true }));
    accepted = servicesReady && observationsAccepted;
  } catch (error) {
    const buildFailureCodes = new Map([
      ["chromium_smoke_docker_build_timeout", "image_build_timeout"],
      ["chromium_smoke_docker_build_output_limit_exceeded", "image_build_output_limit"],
      ["chromium_smoke_docker_build_dependency_unavailable", "image_build_dependency_unavailable"],
      ["chromium_smoke_docker_build_context_invalid", "image_build_context_invalid"],
      ["chromium_smoke_docker_build_os_packages_failed", "image_build_os_packages_failed"],
      ["chromium_smoke_docker_build_playwright_manifest_invalid", "image_build_playwright_manifest_invalid"],
      ["chromium_smoke_docker_build_playwright_import_invalid", "image_build_playwright_import_invalid"],
      ["chromium_smoke_docker_build_playwright_resolution_invalid", "image_build_playwright_resolution_invalid"],
      ["chromium_smoke_docker_build_playwright_version_invalid", "image_build_playwright_version_invalid"],
      ["chromium_smoke_docker_build_playwright_hash_invalid", "image_build_playwright_hash_invalid"],
      ["chromium_smoke_docker_build_playwright_verification_failed", "image_build_playwright_verification_failed"],
      ["chromium_smoke_docker_build_adapter_verification_failed", "image_build_adapter_verification_failed"],
      ["chromium_smoke_docker_build_adapter_manifest_invalid", "image_build_adapter_manifest_invalid"],
      ["chromium_smoke_docker_build_adapter_script_invalid", "image_build_adapter_script_invalid"],
      ["chromium_smoke_docker_build_adapter_worker_bundle_invalid", "image_build_adapter_worker_bundle_invalid"],
      ["chromium_smoke_docker_build_adapter_core_bundle_invalid", "image_build_adapter_core_bundle_invalid"],
      ["chromium_smoke_docker_build_adapter_import_failed", "image_build_adapter_import_failed"],
      ["chromium_smoke_docker_build_playwright_bundle_invalid", "image_build_playwright_bundle_invalid"],
      ["chromium_smoke_docker_build_resource_exhausted", "image_build_resource_exhausted"],
      ["chromium_smoke_docker_build_failed", "image_build_failed"],
    ]);
    const containerFailureCodes = new Map([
      ["chromium_smoke_docker_container_mount_failed", "container_mount_failed"],
      ["chromium_smoke_docker_container_user_invalid", "container_user_invalid"],
      ["chromium_smoke_docker_container_runtime_failed", "container_runtime_failed"],
      ["chromium_smoke_docker_container_shim_failed", "container_shim_failed"],
      ["chromium_smoke_docker_container_permission_denied", "container_permission_denied"],
      ["chromium_smoke_docker_container_operation_not_permitted", "container_operation_not_permitted"],
      ["chromium_smoke_docker_container_read_only_filesystem", "container_read_only_filesystem"],
      ["chromium_smoke_docker_container_network_failed", "container_network_failed"],
      ["chromium_smoke_docker_container_entrypoint_invalid", "container_entrypoint_invalid"],
      ["chromium_smoke_docker_container_command_failed", "container_command_failed"],
      ["chromium_smoke_docker_container_lifecycle_invalid", "container_lifecycle_invalid"],
      ["chromium_smoke_docker_container_command_timeout", "container_command_timeout"],
      ["chromium_smoke_docker_container_output_limit_exceeded", "container_output_limit"],
      ["chromium_smoke_docker_command_aborted", "capture_failed"],
      ["chromium_smoke_docker_command_timeout", "container_command_timeout"],
      ["chromium_smoke_docker_output_limit_exceeded", "container_output_limit"],
      ["chromium_smoke_observation_failed", "browser_observations_incomplete"],
    ]);
    const code = stage === "base_image" && error?.message === "chromium_smoke_base_image_missing"
      ? "base_image_missing"
      : stage === "image_build" ? buildFailureCodes.get(error?.message) ?? "image_build_failed"
        : stage === "topology" ? new Map([
          ["chromium_smoke_topology_network_plan_invalid", "network_plan_invalid"],
          ["chromium_smoke_topology_container_identity_invalid", "container_identity_invalid"],
          ["chromium_smoke_topology_fixture_membership_invalid", "fixture_membership_invalid"],
          ["chromium_smoke_topology_proxy_membership_invalid", "proxy_membership_invalid"],
          ["chromium_smoke_topology_proxy_bind_invalid", "proxy_bind_invalid"],
          ["chromium_smoke_topology_browser_membership_invalid", "browser_membership_invalid"],
          ["chromium_smoke_topology_published_ports_detected", "published_ports_detected"],
          ["chromium_smoke_topology_container_lifecycle_invalid", "container_lifecycle_invalid"],
          ["chromium_smoke_topology_image_ownership_invalid", "image_ownership_invalid"],
        ]).get(error?.message) ?? "capture_failed"
          : containerFailureCodes.get(error?.message) ?? (stage === "browser_create" ? "browser_container_create_failed" : stage === "browser_start" ? "browser_container_start_failed" : stage === "browser_wait" ? "browser_container_wait_failed" : stage === "browser_output" ? "browser_output_invalid" : "capture_failed");
    diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: safeFailureStage(stage), code, accepted: false }));
  } finally {
    let cleanupSucceeded = true;
    const cleanupFailures = [];
    if (plan) {
      const containers = plan.resources.filter(({ type }) => type === "container").reverse();
      const networks = plan.resources.filter(({ type }) => type === "network").reverse();
      const image = plan.resources.filter(({ role }) => role === "image-v2");
      for (const container of containers) {
        try {
          if (started.has(container.resourceName) && !exited.has(container.resourceName)) await cli.stopContainer(container);
          await removeOwned(cli, container, "container", id);
        } catch { cleanupSucceeded = false; cleanupFailures.push("resource_cleanup_failed"); }
      }
      for (const network of networks) {
        try { await removeOwned(cli, network, "network", id); } catch { cleanupSucceeded = false; cleanupFailures.push("resource_cleanup_failed"); }
      }
      for (const builtImage of image) {
        try { await removeOwned(cli, builtImage, "image", id); } catch { cleanupSucceeded = false; cleanupFailures.push("resource_cleanup_failed"); }
      }
    }
    if (sentinelCreateAttempted && cleanupSucceeded) {
      try {
        const candidate = sentinel?.id
          ? await cli.inspectSentinelById(sentinel.id)
          : await cli.inspectSentinelByName(sentinelName);
        if (candidate?.absent !== true && candidate) {
          const candidateId = candidate.id;
          if (!candidate.sentinel || candidate.name !== sentinelName || typeof candidateId !== "string") {
            cleanupSucceeded = false;
            cleanupFailures.push("sentinel_cleanup_failed");
          }
          else {
            await cli.removeSentinelById(candidateId);
            const removed = await cli.inspectSentinelById(candidateId);
            if (removed?.absent !== true) {
              cleanupSucceeded = false;
              cleanupFailures.push("sentinel_cleanup_failed");
            }
          }
        }
      } catch { cleanupSucceeded = false; cleanupFailures.push("sentinel_cleanup_failed"); }
    }
    try { await context?.destroy(); } catch { cleanupSucceeded = false; cleanupFailures.push("context_cleanup_failed"); }
    try { await certificates?.destroy(); } catch { cleanupSucceeded = false; cleanupFailures.push("certificates_cleanup_failed"); }
    if (!cleanupSucceeded) accepted = false;
    if (cleanupFailures.length > 0) {
      diagnostics.push(...[...new Set(cleanupFailures)].map((code) => sanitizeChromiumSmokeDiagnostic({ stage: "cleanup", code, accepted: false })));
    } else diagnostics.push(sanitizeChromiumSmokeDiagnostic({ stage: "cleanup", code: "cleanup_complete", accepted: true }));
    accepted = accepted && cleanupSucceeded;
  }
  return { accepted, diagnostics };
}

export async function runChromiumSmokeLabV2Cli({ dockerBinary = "docker", runId, baseImage = DEFAULT_BASE_IMAGE } = {}) {
  const id = runId ?? (await import("node:crypto")).randomUUID();
  const { createChromiumSmokeDockerCli } = await import("./docker-cli.mjs");
  const resolvedDockerBinary = dockerBinary === "docker" ? await resolveDockerBinary() : dockerBinary;
  const controller = new globalThis.AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  try {
    return await runChromiumSmokeLabV2({ runId: id, dockerBinary: resolvedDockerBinary, baseImage, signal: controller.signal }, { cli: createChromiumSmokeDockerCli({ dockerBinary: resolvedDockerBinary, runId: id }) });
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  }
}

export async function resolveDockerBinary() {
  try {
    const { stdout } = await execFile("which", ["docker"], { encoding: "utf8", maxBuffer: 4096, shell: false });
    const binary = stdout.trim();
    if (!binary.startsWith("/") || binary.includes("\n")) throw new Error("chromium_smoke_docker_binary_invalid");
    return binary;
  } catch {
    throw new Error("chromium_smoke_docker_unavailable");
  }
}
