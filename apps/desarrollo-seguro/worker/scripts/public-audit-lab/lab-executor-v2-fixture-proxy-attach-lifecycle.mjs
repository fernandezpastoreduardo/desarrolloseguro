import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkArguments } from "./lab-executor-v2-network-arguments.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { verifyLabExecutorV2FixtureReadyNetworkInspection } from "./lab-executor-v2-network-plan.mjs";
import { verifyLabExecutorV2FixtureRuntimeInspection } from "./lab-executor-v2-container-inspection.mjs";
import { verifyLabExecutorV2SupportPreStartInspection } from "./lab-executor-v2-container-inspection.mjs";
import { isValidatedLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { startLabExecutorV2FixtureAttachUntilReady } from "./lab-executor-v2-fixture-attach-lifecycle.mjs";

const MAX_TIMEOUT_MS = 15_000;
const OPERATION_TIMEOUT_MS = 15_000;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const FAILURE_CODES = new Set([
  "fixture_proxy_attach_aborted",
  "fixture_proxy_attach_cleanup_failed",
  "fixture_proxy_attach_connect_failed",
  "fixture_proxy_attach_docker_client_invalid",
  "fixture_proxy_attach_final_inspection_invalid",
  "fixture_proxy_attach_fixture_failed",
  "fixture_proxy_attach_input_invalid",
  "fixture_proxy_attach_preconnect_container_invalid",
  "fixture_proxy_attach_preconnect_network_invalid",
  "fixture_proxy_attach_preconnect_unhandled",
  "fixture_proxy_attach_preconnect_invalid",
  "fixture_proxy_attach_support_invalid",
  "fixture_proxy_attach_timeout",
]);

/** Starts the fixture, attaches the proxy to browser-network, and verifies fresh Docker state. */
export async function startLabExecutorV2FixtureProxyAttachLifecycle(input = {}) {
  const parsed = validateInput(input);
  if (!parsed) return failure("fixture_proxy_attach_input_invalid");
  if (!isValidatedLabExecutorV2LocalDockerClient(parsed.dockerClient)) {
    return failure("fixture_proxy_attach_docker_client_invalid");
  }

  const { runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory, supportRun, dockerClient } = parsed;
  const { read, cleanupOwnedResources } = parsed.dependencies;
  const now = parsed.monotonicNow;
  const deadline = now() + parsed.timeoutMs;
  const controller = new globalThis.AbortController();
  let attachedHandle;
  let supportSnapshot;
  let stage = "fixture";
  let cleanupPromise;
  let timer;
  const onAbort = () => controller.abort();
  parsed.signal?.addEventListener("abort", onAbort, { once: true });
  if (parsed.signal?.aborted) controller.abort();
  timer = globalThis.setTimeout(() => controller.abort(), parsed.timeoutMs);

  const remaining = () => {
    const value = Math.floor(deadline - now());
    if (value <= 0) fail("fixture_proxy_attach_timeout");
    if (controller.signal.aborted) fail(parsed.signal?.aborted ? "fixture_proxy_attach_aborted" : "fixture_proxy_attach_timeout");
    return Math.min(value, OPERATION_TIMEOUT_MS);
  };

  const cleanup = async (reasonCode) => {
    if (!cleanupPromise) {
      cleanupPromise = Promise.resolve().then(() => cleanupOwnedResources({
        runId,
        plan,
        resources: supportRun.resources,
        fixtureId: resourceId(supportRun.resources, "fixture"),
        proxyId: resourceId(supportRun.resources, "proxy"),
        reasonCode,
        timeoutMs: OPERATION_TIMEOUT_MS,
        // The ownership-checked coordinator removes the sentinel only after a
        // verified empty inventory; it preserves it automatically on uncertainty.
        preserveSentinel: false,
      })).catch(() => undefined);
    }
    const currentCleanup = cleanupPromise;
    const result = cleanupForAttach(await currentCleanup);
    if (!result.cleanupComplete && cleanupPromise === currentCleanup) cleanupPromise = undefined;
    return result;
  };

  try {
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const fixtureId = resourceId(supportRun.resources, "fixture");
    const proxyId = resourceId(supportRun.resources, "proxy");
    const fixtureNetworkId = networkId(supportRun.resources, "fixture-network");
    const browserNetworkId = networkId(supportRun.resources, "browser-network");

    const attached = await parsed.startAttach({
      dockerClient,
      runId,
      fixtureId,
      signal: controller.signal,
      timeoutMs: remaining(),
      monotonicNow: now,
      inspectSupportCreated: async ({ timeoutMs }) => {
        const snapshot = await read.inspectSupportCreated(readRequest(timeoutMs));
        const receipt = verifySupportSnapshot(snapshot, parsed);
        if (!sameSupportReceiptIdentity(receipt, supportRun.receipt, runId)) fail("fixture_proxy_attach_support_invalid");
        supportSnapshot = snapshot;
        return receipt;
      },
      cleanupOwnedResources: ({ reasonCode }) => cleanup(reasonCode),
    });
    if (!isRecord(attached) || attached.status !== "ready" || !isRecord(attached.handle) ||
        attached.handle.runId !== runId || attached.handle.fixtureId !== fixtureId ||
        typeof attached.handle.closeAfterCleanup !== "function" || !attached.handle.health || !attached.handle.closed) {
      return failure(mapAttachFailure(attached), cleanupProjection(attached));
    }
    attachedHandle = attached.handle;

    stage = "preconnect";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const preConnect = await read.inspectFixtureReady(readRequest(remaining()));
    verifyFixtureReadySnapshot(preConnect, parsed, { fixtureId, proxyId, fixtureNetworkId, browserNetworkId }, supportSnapshot);

    stage = "connect";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const connectArgs = canonicalProxyConnectArgs(plan, networkAddresses, browserNetworkId, proxyId);
    await dockerClient.run(connectArgs, { timeoutMs: remaining(), signal: controller.signal });

    stage = "final";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const finalSnapshot = await read.inspectFixtureRuntime(readRequest(remaining()));
    const receipt = verifyLabExecutorV2FixtureRuntimeInspection({
      plan,
      imageIds,
      fixtureIdentity,
      certificateDirectory,
      networkAddresses,
      rawNetworks: finalSnapshot.rawNetworks,
      rawInspections: finalSnapshot.rawInspections,
    });
    if (receipt.runId !== runId || receipt.phase !== "fixture-running-proxy-connected" || receipt.valid !== true ||
        receipt.containers.find((item) => item.role === "fixture")?.id !== fixtureId ||
        receipt.containers.find((item) => item.role === "proxy")?.id !== proxyId ||
        receipt.networks.find((item) => item.name === plan.names.fixtureNetwork)?.id !== fixtureNetworkId ||
        receipt.networks.find((item) => item.name === plan.names.browserNetwork)?.id !== browserNetworkId) {
      fail("fixture_proxy_attach_final_inspection_invalid");
    }

    const handle = Object.freeze({
      runId,
      close: async () => {
        const result = await attachedHandle.closeAfterCleanup();
        return result?.closed === true ? Object.freeze({ closed: true }) : Object.freeze({ closed: false, code: "fixture_proxy_attach_cleanup_failed" });
      },
    });
    return Object.freeze({ status: "fixture-running-proxy-connected", receipt, handle });
  } catch (error) {
    const code = safeFailureCode(error, stage);
    let cleanupResult;
    if (attachedHandle) {
      let closed;
      try { closed = await attachedHandle.closeAfterCleanup(); } catch { /* The handle owns the cleanup boundary. */ }
      cleanupResult = closed?.closed === true
        ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
        : cleanupHealth(closed);
      if (closed?.closed !== true && attachedHandle) {
        return failure(code, cleanupResult, createRecoveryHandle(runId, attachedHandle));
      }
    } else if (stage === "connect" || stage === "final" || stage === "preconnect") {
      cleanupResult = await cleanup(code);
    }
    return failure(code, cleanupResult);
  } finally {
    globalThis.clearTimeout(timer);
    parsed.signal?.removeEventListener("abort", onAbort);
  }

  function readRequest(timeoutMs) {
    return Object.freeze({
      runId,
      plan,
      networkAddresses,
      imageIds,
      fixtureIdentity,
      certificateDirectory,
      fixtureId: resourceId(supportRun.resources, "fixture"),
      proxyId: resourceId(supportRun.resources, "proxy"),
      fixtureNetworkId: networkId(supportRun.resources, "fixture-network"),
      browserNetworkId: networkId(supportRun.resources, "browser-network"),
      timeoutMs,
      signal: controller.signal,
    });
  }
}

function verifySupportSnapshot(snapshot, input) {
  validateSnapshot(snapshot);
  const receipt = verifyLabExecutorV2SupportPreStartInspection({
    plan: input.plan,
    imageIds: input.imageIds,
    fixtureIdentity: input.fixtureIdentity,
    certificateDirectory: input.certificateDirectory,
    networkAddresses: input.networkAddresses,
    rawNetworks: snapshot.rawNetworks,
    rawInspections: snapshot.rawInspections,
  });
  assertReceiptResourceIdentity(receipt, input.supportRun.resources, input.runId);
  return receipt;
}

function verifyFixtureReadySnapshot(snapshot, input, ids, supportSnapshot) {
  validateSnapshot(snapshot);
  let networks;
  try { networks = verifyLabExecutorV2FixtureReadyNetworkInspection(input.plan, snapshot.rawNetworks, input.networkAddresses); }
  catch { fail("fixture_proxy_attach_preconnect_network_invalid"); }
  assertNetworks(networks, ids, input.plan);
  if (!isRecord(snapshot.rawInspections) || !Array.isArray(snapshot.rawInspections.fixture) ||
      !Array.isArray(snapshot.rawInspections.proxy) || snapshot.rawInspections.fixture.length !== 1 || snapshot.rawInspections.proxy.length !== 1) {
      fail("fixture_proxy_attach_preconnect_container_invalid");
  }
  for (const role of ["fixture", "proxy"]) {
    const raw = snapshot.rawInspections[role][0];
    assertContainerState(raw, role === "fixture" ? "running" : "created");
    const baseline = supportSnapshot?.rawInspections?.[role]?.[0];
    if (!isRecord(baseline) || !isDeepStrictEqual(
      { Id: raw.Id, Name: raw.Name, Image: raw.Image, Config: raw.Config, HostConfig: raw.HostConfig, Mounts: raw.Mounts },
      { Id: baseline.Id, Name: baseline.Name, Image: baseline.Image, Config: baseline.Config, HostConfig: baseline.HostConfig, Mounts: baseline.Mounts },
    )) fail("fixture_proxy_attach_preconnect_container_invalid");
    const expectedId = role === "fixture" ? ids.fixtureId : ids.proxyId;
    if (raw.Id !== expectedId) fail("fixture_proxy_attach_preconnect_container_invalid");
    if (role === "proxy") {
      if (!isDeepStrictEqual(raw.NetworkSettings?.Networks, baseline.NetworkSettings?.Networks)) fail("fixture_proxy_attach_preconnect_container_invalid");
    } else validateFixtureLiveEndpoint(raw, networks, ids.fixtureNetworkId, input.plan.names.fixtureNetwork);
  }
}

function validateFixtureLiveEndpoint(raw, networkProjection, fixtureNetworkId, fixtureNetworkName) {
  const rows = raw.NetworkSettings?.Networks;
  if (!isRecord(rows) || !sameKeys(rows, [fixtureNetworkName])) fail("fixture_proxy_attach_preconnect_container_invalid");
  const endpoint = rows[fixtureNetworkName];
  const network = networkProjection.networks.find(({ id }) => id === fixtureNetworkId);
  const peer = network?.peers.find(({ containerId }) => containerId === raw.Id);
  if (!isRecord(endpoint) || !peer || endpoint.NetworkID !== fixtureNetworkId || endpoint.EndpointID !== peer.endpointId ||
      endpoint.IPAddress !== peer.ipv4Address || endpoint.MacAddress !== peer.macAddress ||
      !isDeepStrictEqual(endpoint.Aliases, ["public-audit-v2-fixture"]) || endpoint.IPAMConfig === null ||
      !isRecord(endpoint.IPAMConfig) || Object.keys(endpoint.IPAMConfig).length > 1 ||
      endpoint.IPAMConfig.IPv4Address !== undefined && endpoint.IPAMConfig.IPv4Address !== peer.ipv4Address) {
    fail("fixture_proxy_attach_preconnect_container_invalid");
  }
}

function canonicalProxyConnectArgs(plan, addresses, browserNetworkId, proxyId) {
  const networkArguments = createLabExecutorV2NetworkArguments({ networkPlan: plan, networkAddresses: addresses });
  const proxy = networkArguments.containers.find(({ name }) => name === plan.names.proxy);
  const connection = proxy?.secondaryConnections?.[0];
  const canonical = connection?.args;
  if (!Array.isArray(canonical) || canonical.length !== 6 || canonical[0] !== "network" || canonical[1] !== "connect" ||
      canonical[2] !== `--ip=${addresses.browserNetwork.proxyIp}` || canonical[3] !== "--network-alias=public-capture-proxy" ||
      canonical[4] !== plan.names.browserNetwork || canonical[5] !== plan.names.proxy ||
      !DOCKER_ID_PATTERN.test(browserNetworkId) || !DOCKER_ID_PATTERN.test(proxyId)) fail("fixture_proxy_attach_preconnect_invalid");
  return Object.freeze([canonical[0], canonical[1], canonical[2], canonical[3], browserNetworkId, proxyId]);
}

function assertReceiptResourceIdentity(receipt, resources, runId) {
  if (receipt.runId !== runId || receipt.phase !== "support-created" || receipt.valid !== true ||
      receipt.containers.length !== 2 || receipt.networks.length !== 2) fail("fixture_proxy_attach_support_invalid");
  const expected = {
    fixture: resourceId(resources, "fixture"),
    proxy: resourceId(resources, "proxy"),
    "fixture-network": networkId(resources, "fixture-network"),
    "browser-network": networkId(resources, "browser-network"),
  };
  for (const container of receipt.containers) if (expected[container.role] !== container.id) fail("fixture_proxy_attach_support_invalid");
  for (const network of receipt.networks) {
    const role = network.name === `public-audit-v2-fixture-${runId}` ? "fixture-network" :
      network.name === `public-audit-v2-browser-${runId}` ? "browser-network" : "";
    if (!role || expected[role] !== network.id) fail("fixture_proxy_attach_support_invalid");
  }
}

function sameSupportReceiptIdentity(actual, supplied, runId) {
  if (!isRecord(supplied) || supplied.valid !== true || supplied.phase !== "support-created" || supplied.runId !== runId ||
      !Array.isArray(supplied.containers) || !Array.isArray(supplied.networks)) return false;
  const identities = (rows) => rows.map(({ role, id, state }) => ({ role, id, state })).sort((a, b) => a.role.localeCompare(b.role));
  return isDeepStrictEqual(identities(actual.containers), identities(supplied.containers)) &&
    isDeepStrictEqual(actual.networks.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
      supplied.networks.map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)));
}

function assertNetworks(networks, ids, plan) {
  if (networks.valid !== true || networks.networks.length !== 2 ||
      networks.networks.find(({ name }) => name === plan.names.fixtureNetwork)?.id !== ids.fixtureNetworkId ||
      networks.networks.find(({ name }) => name === plan.names.browserNetwork)?.id !== ids.browserNetworkId) {
    fail("fixture_proxy_attach_preconnect_network_invalid");
  }
}

function assertContainerState(raw, expected) {
  const state = raw?.State;
  if (!isRecord(raw) || !isRecord(state) || state.Status !== expected || state.Running !== (expected === "running") ||
      state.Paused !== false || state.Restarting !== false || state.OOMKilled !== false || state.Dead !== false || state.Error !== "") {
    fail("fixture_proxy_attach_preconnect_container_invalid");
  }
}

function validateInput(input) {
  try {
    if (!isRecord(input) || !sameKeys(input, [
      "runId", "plan", "networkAddresses", "imageIds", "fixtureIdentity", "certificateDirectory", "supportRun",
      "dockerClient", "signal", "dependencies", "monotonicNow", "timeoutMs", "startAttach",
    ]) || !RUN_ID_PATTERN.test(input.runId) || !isRecord(input.plan) ||
        !isDeepStrictEqual(input.plan, createLabExecutorV2NetworkPlan({ runId: input.runId })) ||
        !isRecord(input.networkAddresses) || input.networkAddresses.runId !== input.runId ||
        !isRecord(input.imageIds) || !sameKeys(input.imageIds, ["fixture", "proxy"]) ||
        !Object.values(input.imageIds).every((id) => typeof id === "string" && IMAGE_ID_PATTERN.test(id)) ||
        input.imageIds.fixture !== input.imageIds.proxy || !isRecord(input.fixtureIdentity) ||
        !sameKeys(input.fixtureIdentity, ["uid", "gid"]) || !Number.isSafeInteger(input.fixtureIdentity.uid) ||
        input.fixtureIdentity.uid < 1 || input.fixtureIdentity.uid > 65534 || !Number.isSafeInteger(input.fixtureIdentity.gid) ||
        input.fixtureIdentity.gid < 1 || input.fixtureIdentity.gid > 65534 || typeof input.certificateDirectory !== "string" ||
        !isRecord(input.supportRun) || !sameKeys(input.supportRun, ["status", "receipt", "resources"]) ||
        input.supportRun.status !== "support-created" || !isRecord(input.supportRun.receipt) ||
        input.supportRun.receipt.valid !== true || input.supportRun.receipt.phase !== "support-created" ||
        input.supportRun.receipt.runId !== input.runId || !isRecord(input.supportRun.resources) ||
        !isRecord(input.dependencies) ||
        !sameKeys(input.dependencies, ["read", "cleanupOwnedResources"]) || !isRecord(input.dependencies.read) ||
        !sameKeys(input.dependencies.read, ["inspectSupportCreated", "inspectFixtureReady", "inspectFixtureRuntime"]) ||
        Object.values(input.dependencies.read).some((fn) => typeof fn !== "function") ||
        typeof input.dependencies.cleanupOwnedResources !== "function" ||
        (input.signal !== undefined && !isAbortSignal(input.signal)) ||
        (input.monotonicNow !== undefined && typeof input.monotonicNow !== "function") ||
        !Number.isSafeInteger(input.timeoutMs ?? MAX_TIMEOUT_MS) || (input.timeoutMs ?? MAX_TIMEOUT_MS) < 1 ||
        (input.timeoutMs ?? MAX_TIMEOUT_MS) > MAX_TIMEOUT_MS ||
        (input.startAttach !== undefined && typeof input.startAttach !== "function")) return undefined;

    // Validate all caller-owned resource identities before using them in Docker argv or cleanup.
    for (const role of ["fixture", "proxy"]) resourceId(input.supportRun.resources, role);
    for (const role of ["fixture-network", "browser-network"]) networkId(input.supportRun.resources, role);
    if (!Array.isArray(input.supportRun.resources.containers) || input.supportRun.resources.containers.length !== 2 ||
        !Array.isArray(input.supportRun.resources.networks) || input.supportRun.resources.networks.length !== 2 ||
        !isRecord(input.supportRun.resources.sentinel) || !DOCKER_ID_PATTERN.test(input.supportRun.resources.sentinel.id) ||
        input.supportRun.resources.sentinel.runId !== input.runId || input.supportRun.resources.sentinel.role !== "sentinel") return undefined;

    const expectedFixtureName = input.plan.names.fixture;
    const expectedProxyName = input.plan.names.proxy;
    const expectedNames = { fixture: expectedFixtureName, proxy: expectedProxyName,
      "fixture-network": input.plan.names.fixtureNetwork, "browser-network": input.plan.names.browserNetwork };
    for (const [role, expectedName] of Object.entries(expectedNames)) {
      const item = role.endsWith("network")
        ? input.supportRun.resources.networks.find((resource) => resource.role === role)
        : input.supportRun.resources.containers.find((resource) => resource.role === role);
      if (!item || item.name !== expectedName || item.runId !== input.runId) return undefined;
    }
    if (typeof input.dependencies.read.inspectSupportCreated !== "function" || typeof input.dependencies.read.inspectFixtureReady !== "function" ||
        typeof input.dependencies.read.inspectFixtureRuntime !== "function") return undefined;

    return {
      ...input,
      monotonicNow: input.monotonicNow ?? (() => performance.now()),
      timeoutMs: input.timeoutMs ?? MAX_TIMEOUT_MS,
      startAttach: input.startAttach ?? startLabExecutorV2FixtureAttachUntilReady,
    };
  } catch { return undefined; }
}

function validateSnapshot(snapshot) {
  if (!isRecord(snapshot) || !sameKeys(snapshot, ["rawNetworks", "rawInspections"]) ||
      !Array.isArray(snapshot.rawNetworks) || !isRecord(snapshot.rawInspections) ||
      !sameKeys(snapshot.rawInspections, ["fixture", "proxy"])) fail("fixture_proxy_attach_support_invalid");
}

function resourceId(resources, role) {
  const rows = resources?.containers;
  const row = Array.isArray(rows) ? rows.find((item) => item?.role === role) : undefined;
  if (!isRecord(row) || !DOCKER_ID_PATTERN.test(row.id)) fail("fixture_proxy_attach_support_invalid");
  return row.id;
}

function networkId(resources, role) {
  const rows = resources?.networks;
  const row = Array.isArray(rows) ? rows.find((item) => item?.role === role) : undefined;
  if (!isRecord(row) || !DOCKER_ID_PATTERN.test(row.id)) fail("fixture_proxy_attach_support_invalid");
  return row.id;
}

function cleanupProjection(result) {
  return isRecord(result) ? normalizeCleanup(result) : { cleanupComplete: false, sentinelPreserved: true };
}

function cleanupHealth(health) {
  return isRecord(health) && health.cleanupComplete === true
    ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
    : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: health?.sentinelPreserved !== false };
}

function normalizeCleanup(value) {
  if (isRecord(value) && value.cleanupComplete === true && value.inventoryEmpty === true && value.sentinelPreserved === false) {
    return { cleanupComplete: true, sentinelPreserved: false };
  }
  return { cleanupComplete: false, sentinelPreserved: value?.sentinelPreserved !== false };
}

function cleanupForAttach(value) {
  const normalized = normalizeCleanup(value);
  return normalized.cleanupComplete
    ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
    : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: normalized.sentinelPreserved };
}

function failure(code, cleanup = undefined, handle = undefined) {
  const safeCode = FAILURE_CODES.has(code) ? code : "fixture_proxy_attach_input_invalid";
  const normalized = cleanup ? normalizeCleanup(cleanup) : { cleanupComplete: false, sentinelPreserved: true };
  return Object.freeze({ status: "failed", code: safeCode, ...normalized, ...(handle ? { handle } : {}) });
}

function createRecoveryHandle(runId, attachedHandle) {
  return Object.freeze({
    runId,
    close: async () => {
      try {
        const result = await attachedHandle.closeAfterCleanup();
        return result?.closed === true
          ? Object.freeze({ closed: true })
          : Object.freeze({ closed: false, code: "fixture_proxy_attach_cleanup_failed" });
      } catch {
        return Object.freeze({ closed: false, code: "fixture_proxy_attach_cleanup_failed" });
      }
    },
  });
}

function safeFailureCode(error, stage) {
  if (error?.message && FAILURE_CODES.has(error.message)) return error.message;
  if (stage === "preconnect") return "fixture_proxy_attach_preconnect_unhandled";
  if (stage === "connect") return "fixture_proxy_attach_connect_failed";
  if (stage === "final") return "fixture_proxy_attach_final_inspection_invalid";
  if (stage === "fixture") return "fixture_proxy_attach_fixture_failed";
  return "fixture_proxy_attach_input_invalid";
}

function mapAttachFailure(result) {
  if (result?.code === "fixture_attach_inspection_invalid") return "fixture_proxy_attach_support_invalid";
  if (result?.code === "fixture_attach_cleanup_failed") return "fixture_proxy_attach_cleanup_failed";
  if (result?.code === "fixture_attach_timeout") return "fixture_proxy_attach_timeout";
  if (result?.code === "fixture_attach_aborted") return "fixture_proxy_attach_aborted";
  return "fixture_proxy_attach_fixture_failed";
}

function throwIfAborted(signal, externalSignal, remaining) {
  if (externalSignal?.aborted) fail("fixture_proxy_attach_aborted");
  if (signal.aborted) fail("fixture_proxy_attach_timeout");
  remaining();
}

function sameKeys(value, expected) {
  return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort());
}

function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function isAbortSignal(value) {
  return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" &&
    typeof value.removeEventListener === "function";
}
function fail(code) { throw new Error(code); }
