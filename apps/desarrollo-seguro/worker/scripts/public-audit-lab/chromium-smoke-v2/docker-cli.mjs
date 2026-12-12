import { execFile as execFileCallback } from "node:child_process";
import { Buffer } from "node:buffer";
import { realpath } from "node:fs/promises";
import { promisify } from "node:util";
import { isAbsolute, resolve, sep } from "node:path";
import { isIPv4 } from "node:net";
import { createChromiumSmokeResourceNames } from "./docker-plan.mjs";
import { sanitizeChromiumSmokeDiagnostic } from "./diagnostic-contract.mjs";

const execFileDefault = promisify(execFileCallback);
const RUN_LABEL = "org.desarrolloseguro.lab.run";
const ROLE_LABEL = "org.desarrolloseguro.lab.role";
const SENTINEL_LABEL = "org.desarrolloseguro.lab.sentinel";
const SENTINEL_VALUE = "preserve-until-verified";
const DEFAULT_MAX_OUTPUT_BYTES = 256 * 1024;
const DEFAULT_COMMAND_TIMEOUT_MS = 15_000;
const LONG_COMMAND_TIMEOUT_MS = 120_000;
const BASE_IMAGE_PATTERN = /^mcr\.microsoft\.com\/playwright:v1\.65\.0-noble@sha256:[a-f0-9]{64}$/u;
const ROLE_ENTRYPOINTS = Object.freeze({
  fixture: "/opt/public-audit-lab-v2/fixture-entrypoint.mjs",
  proxy: "/opt/public-audit-lab-v2/proxy-entrypoint.mjs",
  browser: "/opt/public-audit-lab-v2/browser-entrypoint.mjs",
});
const ROLE_ENVIRONMENT_KEYS = Object.freeze({
  fixture: new Set(["DS_LAB_RUN_ID", "DS_LAB_HOSTNAME", "DS_LAB_CERTIFICATE_PATH", "DS_LAB_PRIVATE_KEY_PATH"]),
  proxy: new Set(["DS_LAB_RUN_ID", "DS_LAB_FIXTURE_ALIAS", "DS_LAB_ALLOWED_HOSTS", "DS_LAB_FIXTURE_PORT", "DS_LAB_PROXY_HOST", "DS_LAB_PROXY_PORT"]),
  browser: new Set(["DS_LAB_RUN_ID", "HOME", "NSS_DB", "DS_LAB_PROXY_URL", "DS_LAB_FIXTURE_ADDRESS"]),
});

function fail(code) {
  throw new Error(code);
}

function isDockerResourceNotFound(stderr) {
  if (typeof stderr !== "string") return false;
  const message = stderr.trim().replace(/^(?:Error response from daemon:|Error:)\s*/iu, "");
  const resourceName = "[A-Za-z0-9][A-Za-z0-9._:/@-]{0,255}";
  return new RegExp(`^(?:No such (?:object|container|network|image): ${resourceName}|(?:network|container|image) ${resourceName} not found)$`, "iu").test(message);
}

function buildFailureCode(error) {
  if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" || error?.message === "chromium_smoke_docker_output_limit_exceeded") {
    return "chromium_smoke_docker_build_output_limit_exceeded";
  }
  if (error?.code === "ETIMEDOUT" || error?.killed === true || error?.message === "chromium_smoke_docker_command_timeout") {
    return "chromium_smoke_docker_build_timeout";
  }
  // Docker BuildKit may route build-step output to stdout. Inspect both streams
  // only in memory; callers receive only the stable code below.
  const buildOutput = [error?.stdout, error?.stderr]
    .filter((stream) => typeof stream === "string")
    .join("\n")
    // eslint-disable-next-line no-control-regex -- Strip terminal escape sequences before matching only safe codes.
    .replace(/\u001B(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007]*(?:\u0007|\u001B\\))/gu, "");
  if (/lab_build_os_packages_failed/u.test(buildOutput)) return "chromium_smoke_docker_build_os_packages_failed";
  if (/lab_build_playwright_manifest_invalid/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_manifest_invalid";
  if (/lab_build_playwright_import_invalid/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_import_invalid";
  if (/lab_build_playwright_resolution_invalid/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_resolution_invalid";
  if (/lab_build_playwright_version_invalid/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_version_invalid";
  if (/lab_build_playwright_hash_invalid/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_hash_invalid";
  if (/lab_build_playwright_verification_failed/u.test(buildOutput)) return "chromium_smoke_docker_build_playwright_verification_failed";
  if (/lab_build_adapter_verification_failed/u.test(buildOutput)) return "chromium_smoke_docker_build_adapter_verification_failed";
  if (/chromium_smoke_adapter_runtime_(?:manifest|inventory|symlink)_invalid/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_adapter_manifest_invalid";
  }
  if (/chromium_smoke_adapter_script_(?:inventory|hash)_invalid/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_adapter_script_invalid";
  }
  if (/chromium_smoke_adapter_(?:worker_package|worker_inventory|worker_hash)_invalid/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_adapter_worker_bundle_invalid";
  }
  if (/chromium_smoke_adapter_(?:core_package|core_entry|core_inventory|core_hash)_invalid/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_adapter_core_bundle_invalid";
  }
  if (/chromium_smoke_adapter_runtime_import_invalid|RUN node verify-adapter-runtime\.mjs[\s\S]{0,2048}(?:ERR_MODULE_NOT_FOUND|Cannot find (?:package|module)|SyntaxError|ReferenceError|ERR_UNKNOWN_FILE_EXTENSION)/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_adapter_import_failed";
  }
  if (/chromium_smoke_playwright_(?:bundle|package|manifest)_[a-z_]+/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_playwright_bundle_invalid";
  }
  if (/(?:no space left on device|not enough disk space|out of disk space|resource temporarily unavailable)/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_resource_exhausted";
  }
  if (/(?:unable to locate package|no installation candidate|failed to fetch|temporary failure resolving|could not resolve|repository .* is not signed)/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_dependency_unavailable";
  }
  if (/(?:failed to calculate checksum|(?:COPY|ADD) failed|failed to read dockerfile|unable to prepare context|no such file or directory)/iu.test(buildOutput)) {
    return "chromium_smoke_docker_build_context_invalid";
  }
  return "chromium_smoke_docker_build_failed";
}

function containerFailureCode(error) {
  if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" || error?.message === "chromium_smoke_docker_output_limit_exceeded") {
    return "chromium_smoke_docker_container_output_limit_exceeded";
  }
  if (error?.code === "ETIMEDOUT" || error?.killed === true || error?.message === "chromium_smoke_docker_command_timeout") {
    return "chromium_smoke_docker_container_command_timeout";
  }
  const stderr = typeof error?.stderr === "string" ? error.stderr : "";
  if (/(?:invalid mount config|bind source path .* does not exist|mounts denied|source path .* is not a directory|not a directory)/iu.test(stderr)) {
    return "chromium_smoke_docker_container_mount_failed";
  }
  if (/(?:unable to find user|unable to resolve user|invalid user|no matching entries in passwd)/iu.test(stderr)) {
    return "chromium_smoke_docker_container_user_invalid";
  }
  if (/failed to create shim task/iu.test(stderr)) return "chromium_smoke_docker_container_shim_failed";
  if (/read-only file system/iu.test(stderr)) return "chromium_smoke_docker_container_read_only_filesystem";
  if (/operation not permitted/iu.test(stderr)) return "chromium_smoke_docker_container_operation_not_permitted";
  if (/permission denied/iu.test(stderr)) return "chromium_smoke_docker_container_permission_denied";
  if (/(?:failed to set up container networking|network .* not found|requested ip address .* (?:not available|already in use)|failed to allocate gateway|endpoint with name .* already exists)/iu.test(stderr)) {
    return "chromium_smoke_docker_container_network_failed";
  }
  if (/(?:executable file not found|exec format error|no such file or directory.*(?:entrypoint|executable)|exec: .*not found)/iu.test(stderr)) {
    return "chromium_smoke_docker_container_entrypoint_invalid";
  }
  return "chromium_smoke_docker_container_command_failed";
}

function safeRunId(value) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value)) {
    return fail("chromium_smoke_docker_run_id_invalid");
  }
  return value.toLowerCase();
}

function safeString(value, code, maxLength = 4096) {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength || value.includes("\0")) return fail(code);
  return value;
}

function safeAbsolutePath(value, code) {
  safeString(value, code);
  if (!isAbsolute(value) || value.split(sep).includes("..")) return fail(code);
  return value;
}

function safeRunResource(resource, runId, expectedType) {
  const names = createChromiumSmokeResourceNames(runId);
  const expectedTypes = {
    "fixture-network": ["network", names.fixtureNetwork],
    "browser-network": ["network", names.browserNetwork],
    fixture: ["container", names.fixture],
    proxy: ["container", names.proxy],
    browser: ["container", names.browser],
    "image-v2": ["image", names.image],
  };
  const role = resource?.role;
  const expected = expectedTypes[role];
  if (!expected || expected[0] !== expectedType || resource.type && resource.type !== expectedType ||
      resource.resourceName !== expected[1] || resource.labels?.[RUN_LABEL] !== runId || resource.labels?.[ROLE_LABEL] !== role) {
    return fail("chromium_smoke_docker_plan_invalid");
  }
  return { role, resourceName: expected[1] };
}

function expectedResourceDescriptor(resource, runId) {
  const expected = createChromiumSmokeResourceNames(runId);
  const kind = resourceType(resource?.kind);
  const role = safeString(resource?.role, "chromium_smoke_docker_plan_invalid", 32);
  const name = safeString(resource?.name ?? resource?.resourceName, "chromium_smoke_docker_plan_invalid", 256);
  const namesByRole = {
    "fixture-network": ["network", expected.fixtureNetwork],
    "browser-network": ["network", expected.browserNetwork],
    fixture: ["container", expected.fixture],
    proxy: ["container", expected.proxy],
    browser: ["container", expected.browser],
    "image-v2": ["image", expected.image],
  };
  const shape = namesByRole[role];
  if (!shape || kind !== shape[0] || name !== shape[1] || resource.runId !== runId) fail("chromium_smoke_docker_plan_invalid");
  return { type: kind, role, resourceName: name };
}

function outputText(value, code) {
  if (typeof value === "string") return value;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value).toString("utf8");
  if (value === undefined || value === null) return "";
  return fail(code);
}

function parseInspect(stdout) {
  try {
    const parsed = JSON.parse(stdout);
    if (Array.isArray(parsed) && parsed.length === 1) return parsed[0];
    if (!Array.isArray(parsed) && parsed && typeof parsed === "object") return parsed;
  } catch { /* Reduced to a stable code below. */ }
  return fail("chromium_smoke_docker_inspect_invalid");
}

function labelsFor(type, value) {
  if (type === "network") return value?.Labels;
  if (type === "image") return value?.Config?.Labels;
  return value?.Config?.Labels;
}

function idFor(type, value) {
  return type === "network" ? value?.Id : value?.Id;
}

function nameFor(type, value) {
  if (type === "container") return typeof value?.Name === "string" ? value.Name.replace(/^\//u, "") : "";
  if (type === "network") return value?.Name;
  if (type === "image") return Array.isArray(value?.RepoTags) ? value.RepoTags[0] : value?.Id;
  return "";
}

function safeId(value) {
  return typeof value === "string" && /^(?:sha256:)?[a-f0-9]{64}$/u.test(value);
}

function resourceType(type) {
  if (type === "container" || type === "network" || type === "image") return type;
  return fail("chromium_smoke_docker_resource_type_invalid");
}

function projectInspection(type, value) {
  const labels = labelsFor(type, value);
  if (!labels || typeof labels !== "object" || Array.isArray(labels)) return fail("chromium_smoke_docker_inspect_invalid");
  const safeLabels = {
    runId: typeof labels[RUN_LABEL] === "string" ? labels[RUN_LABEL] : null,
    role: typeof labels[ROLE_LABEL] === "string" ? labels[ROLE_LABEL] : null,
    sentinel: typeof labels[SENTINEL_LABEL] === "string" ? labels[SENTINEL_LABEL] : null,
  };
  if (type === "network") {
    const networks = value?.Containers && typeof value.Containers === "object" ? Object.keys(value.Containers).sort() : [];
    return {
      id: idFor(type, value), name: nameFor(type, value), ...safeLabels,
      internal: value.Internal === true,
      subnets: Array.isArray(value?.IPAM?.Config) ? value.IPAM.Config.map((entry) => entry?.Subnet).filter((entry) => typeof entry === "string") : [],
      connectedContainerIds: networks,
    };
  }
  if (type === "image") return { id: idFor(type, value), name: nameFor(type, value), ...safeLabels };
  const networkRows = value?.NetworkSettings?.Networks;
  const networks = networkRows && typeof networkRows === "object"
    ? Object.fromEntries(Object.entries(networkRows).map(([name, row]) => [name, { ipAddress: typeof row?.IPAddress === "string" ? row.IPAddress : "" }]))
    : {};
  const portBindings = value?.HostConfig?.PortBindings;
  const publishedPorts = portBindings && typeof portBindings === "object"
    ? Object.values(portBindings).flatMap((rows) => Array.isArray(rows) ? rows : []).filter(Boolean).length
    : 0;
  return {
    id: idFor(type, value), name: nameFor(type, value), ...safeLabels,
    state: typeof value?.State?.Status === "string" ? value.State.Status : "unknown",
    image: typeof value?.Config?.Image === "string" ? value.Config.Image : "",
    networks, publishedPorts,
  };
}

function validateEnvironment(role, environment, runId) {
  const allowed = ROLE_ENVIRONMENT_KEYS[role];
  if (!allowed || !environment || typeof environment !== "object" || Array.isArray(environment) ||
      Object.keys(environment).some((key) => !allowed.has(key))) fail("chromium_smoke_docker_container_environment_invalid");
  for (const [key, value] of Object.entries(environment)) {
    if (typeof value !== "string" || value.length > 4096 || value.includes("\0")) fail("chromium_smoke_docker_container_environment_invalid");
    const expected = {
      DS_LAB_RUN_ID: runId,
      DS_LAB_HOSTNAME: `scan-${runId}.example.net`,
      DS_LAB_CERTIFICATE_PATH: "/run/public-audit-lab/leaf.pem",
      DS_LAB_PRIVATE_KEY_PATH: "/run/public-audit-lab/leaf.key",
      DS_LAB_FIXTURE_ALIAS: `public-audit-smoke-fixture-${runId}`,
      DS_LAB_ALLOWED_HOSTS: `scan-${runId}.example.net,scan-negative-${runId}.example.net`,
      DS_LAB_FIXTURE_PORT: "8443",
      DS_LAB_PROXY_PORT: "3128",
      HOME: "/tmp/public-audit-lab-v2",
      NSS_DB: "/tmp/public-audit-lab-v2/.local/share/pki/nssdb",
      DS_LAB_PROXY_URL: "http://public-audit-smoke-proxy:3128",
    }[key];
    if (expected !== undefined && value !== expected) fail("chromium_smoke_docker_container_environment_invalid");
    if (key === "DS_LAB_PROXY_HOST" && !isIPv4(value)) fail("chromium_smoke_docker_container_environment_invalid");
    if (key === "DS_LAB_FIXTURE_ADDRESS" && !isIPv4(value)) fail("chromium_smoke_docker_container_environment_invalid");
    if (key === "HOME" && value !== "/tmp/public-audit-lab-v2" &&
        !/^\/tmp\/public-audit-lab-v2\/scenario-(?:trusted-ca|no-ca|wrong-san)$/u.test(value)) {
      fail("chromium_smoke_docker_container_environment_invalid");
    }
    if (key === "NSS_DB" && !value.endsWith("/.local/share/pki/nssdb")) fail("chromium_smoke_docker_container_environment_invalid");
  }
  return environment;
}

function sanitizeOutputLines(stdout) {
  const lines = stdout.split(/\r?\n/u).filter(Boolean);
  if (lines.length === 0) return { diagnostics: [], failureCode: "chromium_smoke_docker_browser_start_output_empty" };
  if (lines.length > 32) return { diagnostics: [], failureCode: "chromium_smoke_docker_browser_start_output_json_invalid" };
  const diagnostics = [];
  for (const line of lines) {
    let value;
    try { value = JSON.parse(line); }
    catch { return { diagnostics, failureCode: "chromium_smoke_docker_browser_start_output_json_invalid" }; }
    try { diagnostics.push(sanitizeChromiumSmokeDiagnostic(value)); }
    catch { return { diagnostics, failureCode: "chromium_smoke_docker_browser_start_output_schema_invalid" }; }
  }
  return { diagnostics, failureCode: null };
}

export function summarizeChromiumSmokeProcessOutcome(state) {
  const oomKilled = state?.OOMKilled === true;
  const runtimeErrorPresent = typeof state?.Error === "string" && state.Error.length > 0;
  const exitCode = Number.isSafeInteger(state?.ExitCode) ? state.ExitCode : null;
  let exitCodeClass = "unavailable";
  if (exitCode === 0) exitCodeClass = "0";
  else if (exitCode !== null) {
    if (oomKilled || exitCode === 137) exitCodeClass = "killed";
    else if (exitCode === 126) exitCodeClass = "permission_denied";
    else if (exitCode === 127) exitCodeClass = "command_not_found";
    else if (exitCode === 130 || exitCode === 143) exitCodeClass = "aborted";
    else if ([134, 135, 136, 139].includes(exitCode)) exitCodeClass = "crashed";
    else exitCodeClass = "other_nonzero";
  }
  return { oomKilled, runtimeErrorPresent, exitCodeClass, stderrClass: "unavailable" };
}

export function summarizeChromiumSmokeStderr(stderr) {
  if (typeof stderr !== "string") return "unavailable";
  if (stderr.length === 0) return "empty";
  if (/no usable sandbox|failed to move to new namespace|zygote.*sandbox/iu.test(stderr)) return "sandbox_failure";
  if (/ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|cannot find (?:package|module)|failed to resolve module/iu.test(stderr)) return "module_resolution";
  if (/SyntaxError|ERR_SYNTAX|unexpected token/iu.test(stderr)) return "syntax_error";
  if (/error while loading shared libraries|cannot open shared object file|shared library.*missing/iu.test(stderr)) return "shared_library_missing";
  if (/EACCES|EPERM|permission denied|operation not permitted/iu.test(stderr)) return "permission_denied";
  return "other_nonempty";
}

/** A bounded argv-only adapter for run-owned V2 LAB Docker resources. */
export function createChromiumSmokeDockerCli({
  dockerBinary = "/usr/bin/docker",
  runId: rawRunId,
  execute = execFileDefault,
  maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES,
} = {}) {
  const runId = safeRunId(rawRunId);
  safeAbsolutePath(dockerBinary, "chromium_smoke_docker_binary_invalid");
  if (typeof execute !== "function" || !Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1 || maxOutputBytes > 1024 * 1024) {
    fail("chromium_smoke_docker_cli_configuration_invalid");
  }
  const names = createChromiumSmokeResourceNames(runId);
  const attachedOutputByContainerId = new Map();

  const invoke = async (args, { signal, captureStartFailure = false } = {}) => {
    try {
      const timeout = args[0] === "build" || args[0] === "wait" || args[0] === "start" && args.includes("--attach")
        ? LONG_COMMAND_TIMEOUT_MS : DEFAULT_COMMAND_TIMEOUT_MS;
      if (signal !== undefined && (!signal || typeof signal.aborted !== "boolean" || typeof signal.addEventListener !== "function")) {
        fail("chromium_smoke_docker_signal_invalid");
      }
      const options = { shell: false, windowsHide: true, encoding: "utf8", maxBuffer: maxOutputBytes, timeout };
      if (signal) options.signal = signal;
      const result = await execute(dockerBinary, args, options);
      const stdout = outputText(result?.stdout, "chromium_smoke_docker_output_invalid");
      const stderr = outputText(result?.stderr, "chromium_smoke_docker_output_invalid");
      if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > maxOutputBytes) fail("chromium_smoke_docker_output_limit_exceeded");
      return { stdout, stderr };
    } catch (error) {
      const stderr = typeof error?.stderr === "string" ? error.stderr : "";
      if (captureStartFailure && args[0] === "start" && Number.isInteger(error?.code) && error.code >= 0 && error.code <= 255) {
        const stdout = outputText(error?.stdout, "chromium_smoke_docker_output_invalid");
        if (Buffer.byteLength(stdout) + Buffer.byteLength(stderr) > maxOutputBytes) fail("chromium_smoke_docker_output_limit_exceeded");
        return { stdout, stderr, exitCode: error.code, commandFailed: true };
      }
      if (args[0] === "build") fail(buildFailureCode(error));
      if (args[0] === "create" || args[0] === "start") fail(containerFailureCode(error));
      if (isDockerResourceNotFound(stderr)) fail("chromium_smoke_docker_resource_absent");
      if (error?.code === "ABORT_ERR") fail("chromium_smoke_docker_command_aborted");
      if (error?.code === "ETIMEDOUT" || error?.killed === true) fail("chromium_smoke_docker_command_timeout");
      if (error instanceof Error && error.message === "chromium_smoke_docker_output_limit_exceeded") throw error;
      if (error instanceof Error && error.message === "chromium_smoke_docker_output_invalid") throw error;
      if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") fail("chromium_smoke_docker_output_limit_exceeded");
      fail("chromium_smoke_docker_command_failed");
    }
  };

  const inspectRaw = async (type, identifier) => {
    const kind = resourceType(type);
    safeString(identifier, "chromium_smoke_docker_resource_invalid", 256);
    const { stdout } = await invoke(["inspect", `--type=${kind}`, identifier]);
    const value = parseInspect(stdout);
    if (!safeId(idFor(kind, value))) fail("chromium_smoke_docker_inspect_invalid");
    return value;
  };

  const describeOwned = (resource) => {
    if (resource && Object.hasOwn(resource, "kind")) return expectedResourceDescriptor(resource, runId);
    const type = resourceType(resource?.type);
    return { type, ...safeRunResource(resource, runId, type) };
  };

  const ensureOwned = async (resource) => {
    const checked = describeOwned(resource);
    const type = checked.type;
    const inspected = await inspectRaw(type, checked.resourceName);
    const labels = labelsFor(type, inspected);
    if (nameFor(type, inspected) !== checked.resourceName || labels?.[RUN_LABEL] !== runId || labels?.[ROLE_LABEL] !== checked.role) {
      fail("chromium_smoke_docker_ownership_mismatch");
    }
    return { type, id: idFor(type, inspected), role: checked.role, resourceName: checked.resourceName, inspected };
  };

  return Object.freeze({
    async verifyBaseImagePresent(baseImage) {
      safeString(baseImage, "chromium_smoke_docker_image_plan_invalid", 256);
      if (!BASE_IMAGE_PATTERN.test(baseImage)) fail("chromium_smoke_docker_image_plan_invalid");
      let inspected;
      try {
        inspected = await inspectRaw("image", baseImage);
      } catch (error) {
        if (error instanceof Error && error.message === "chromium_smoke_docker_resource_absent") return { present: false, image: baseImage };
        throw error;
      }
      const [, repository, tag, digest] = baseImage.match(/^(mcr\.microsoft\.com\/playwright):([^/:]+)@(sha256:[a-f0-9]{64})$/u) ?? [];
      const canonicalDigest = `${repository}@${digest}`;
      const expectedTag = `${repository}:${tag}`;
      const repoTags = Array.isArray(inspected.RepoTags) ? inspected.RepoTags : [];
      if (!Array.isArray(inspected.RepoDigests) || !inspected.RepoDigests.includes(canonicalDigest) ||
          repoTags.length > 0 && !repoTags.includes(expectedTag)) {
        fail("chromium_smoke_docker_base_image_digest_mismatch");
      }
      return { present: true, image: baseImage, id: idFor("image", inspected) };
    },

    async build(imagePlan, contextDirectory) {
      const baseImage = safeString(imagePlan?.baseImage, "chromium_smoke_docker_image_plan_invalid");
      if (!BASE_IMAGE_PATTERN.test(baseImage) || imagePlan?.dockerfilePath !== "Dockerfile.chromium-smoke-v2") {
        fail("chromium_smoke_docker_image_plan_invalid");
      }
      const context = safeAbsolutePath(contextDirectory, "chromium_smoke_docker_context_invalid");
      let realContext;
      let realDockerfile;
      try {
        realContext = await realpath(context);
        realDockerfile = await realpath(resolve(realContext, imagePlan.dockerfilePath));
      } catch {
        fail("chromium_smoke_docker_context_invalid");
      }
      const expectedDockerfile = resolve(realContext, "Dockerfile.chromium-smoke-v2");
      if (!realDockerfile.startsWith(`${realContext}${sep}`) || realDockerfile !== expectedDockerfile) {
        fail("chromium_smoke_docker_context_invalid");
      }
      const image = names.image;
      await invoke([
        "build", "--pull=false", "--file", realDockerfile,
        "--label", `${RUN_LABEL}=${runId}`, "--label", `${ROLE_LABEL}=image-v2`,
        "--tag", image, realContext,
      ]);
      return { built: true, image };
    },

    async createNetwork(network) {
      if (!network || network.internal !== true || ![names.fixtureNetwork, names.browserNetwork].includes(network.name)) {
        fail("chromium_smoke_docker_network_plan_invalid");
      }
      const role = network.name === names.fixtureNetwork ? "fixture-network" : "browser-network";
      safeString(network.subnet, "chromium_smoke_docker_network_plan_invalid", 32);
      safeString(network.gateway, "chromium_smoke_docker_network_plan_invalid", 32);
      if (!/^\d{1,3}(?:\.\d{1,3}){3}\/24$/u.test(network.subnet) || !isIPv4(network.subnet.slice(0, -3)) || !isIPv4(network.gateway)) {
        fail("chromium_smoke_docker_network_plan_invalid");
      }
      await invoke([
        "network", "create", "--driver=bridge", "--internal", `--subnet=${network.subnet}`, `--gateway=${network.gateway}`,
        `--label=${RUN_LABEL}=${runId}`, `--label=${ROLE_LABEL}=${role}`, network.name,
      ]);
      return { created: true, name: network.name, role };
    },

    async createContainer(containerPlan) {
      const resource = containerPlan?.resource;
      const checked = safeRunResource(resource, runId, "container");
      const role = checked.role;
      if (!ROLE_ENTRYPOINTS[role] || containerPlan.entrypoint !== "node" ||
          !Array.isArray(containerPlan.command) || containerPlan.command.length !== 1 ||
          containerPlan.command[0] !== ROLE_ENTRYPOINTS[role] || containerPlan.image !== names.image) {
        fail("chromium_smoke_docker_container_plan_invalid");
      }
      const expectedNetworks = role === "fixture" ? [names.fixtureNetwork] : [names.browserNetwork];
      if (!Array.isArray(resource.networks) || resource.networks.length !== expectedNetworks.length ||
          !expectedNetworks.every((network, index) => resource.networks[index] === network)) {
        fail("chromium_smoke_docker_container_plan_invalid");
      }
      const primaryNetwork = expectedNetworks[0];
      const address = resource.networkAddresses?.[primaryNetwork];
      if (typeof address !== "string" || !isIPv4(address)) fail("chromium_smoke_docker_container_plan_invalid");
      const expectedUser = role === "fixture" ? resource.user : "10001:10001";
      if (role === "fixture") parseUnprivilegedIdentity(resource.user);
      if (resource.publishedPorts?.length !== 0 || resource.privileged !== false || resource.readOnlyRootFs !== true ||
          resource.noNewPrivileges !== true || !Array.isArray(resource.capabilities) || resource.capabilities.length !== 0 ||
          resource.user !== expectedUser || !Number.isSafeInteger(resource.memoryLimitBytes) || resource.memoryLimitBytes < 1 ||
          !Number.isFinite(resource.cpuLimit) || resource.cpuLimit <= 0 || !Number.isSafeInteger(resource.pidsLimit) || resource.pidsLimit < 1) {
        fail("chromium_smoke_docker_container_plan_invalid");
      }
      const environment = validateEnvironment(role, containerPlan.environment ?? {}, runId);
      const envArguments = Object.entries(environment).sort(([left], [right]) => left.localeCompare(right)).map(([key, value]) => `--env=${key}=${value}`);
      const aliases = containerPlan.networkAliases ?? [];
      const expectedAlias = role === "fixture" ? `public-audit-smoke-fixture-${runId}` :
        role === "proxy" ? "public-audit-smoke-proxy" : null;
      if (!Array.isArray(aliases) || (expectedAlias ? aliases.length !== 1 || aliases[0] !== expectedAlias : aliases.length !== 0)) {
        fail("chromium_smoke_docker_container_alias_invalid");
      }
      const mountArguments = createMountArguments(role, resource.mounts ?? [], containerPlan.certificateDirectory, resource.user);
      const tmpfsArguments = createTmpfsArguments(resource.tmpfs, role);
      const args = [
        "create", `--name=${checked.resourceName}`,
        `--label=${RUN_LABEL}=${runId}`, `--label=${ROLE_LABEL}=${role}`,
        `--network=${primaryNetwork}`, `--ip=${address}`,
        ...aliases.map((alias) => `--network-alias=${alias}`),
        "--read-only", `--user=${resource.user}`, "--cap-drop=ALL", "--security-opt=no-new-privileges",
        `--pids-limit=${resource.pidsLimit}`, `--memory=${resource.memoryLimitBytes}b`,
        `--memory-swap=${resource.memoryLimitBytes}b`, `--cpus=${resource.cpuLimit}`,
        "--log-driver=none", ...tmpfsArguments, ...mountArguments, ...envArguments,
        `--entrypoint=${containerPlan.entrypoint}`, containerPlan.image, ...containerPlan.command,
      ];
      await invoke(args);
      return { created: true, name: checked.resourceName, role };
    },

    async connectNetwork(networkName, containerName, { aliases = [], ip } = {}) {
      if (containerName !== names.proxy || networkName !== names.fixtureNetwork ||
          !Array.isArray(aliases) || aliases.length !== 0 || typeof ip !== "string" || !isIPv4(ip)) {
        fail("chromium_smoke_docker_network_connection_invalid");
      }
      const args = ["network", "connect", `--ip=${ip}`];
      args.push(networkName, containerName);
      await invoke(args);
      return { connected: true, networkName, containerName, aliases: [] };
    },

    async startContainer(resource, { attachOutput = false } = {}) {
      const owned = await ensureOwned(resource);
      if (owned.type !== "container") fail("chromium_smoke_docker_resource_type_invalid");
      if (typeof attachOutput !== "boolean" || attachOutput && owned.role !== "browser") fail("chromium_smoke_docker_start_options_invalid");
      const result = await invoke(attachOutput ? ["start", "--attach", owned.id] : ["start", owned.id], { captureStartFailure: true });
      const afterStart = await inspectRaw("container", owned.id);
      if (idFor("container", afterStart) !== owned.id || nameFor("container", afterStart) !== owned.resourceName ||
          labelsFor("container", afterStart)?.[RUN_LABEL] !== runId || labelsFor("container", afterStart)?.[ROLE_LABEL] !== owned.role) {
        fail("chromium_smoke_docker_ownership_mismatch");
      }
      const state = afterStart?.State?.Status;
      if (state === "exited" || state === "dead") {
        if (owned.role !== "fixture" && owned.role !== "proxy" && !attachOutput) fail("chromium_smoke_docker_container_lifecycle_invalid");
        let outputFailureCode;
        let processOutcome;
        if (attachOutput) {
          const output = sanitizeOutputLines(result.stdout);
          attachedOutputByContainerId.set(owned.id, output.diagnostics);
          outputFailureCode = output.failureCode;
          processOutcome = { ...summarizeChromiumSmokeProcessOutcome(afterStart?.State), stderrClass: summarizeChromiumSmokeStderr(result.stderr) };
        }
        const exitCode = Number.isSafeInteger(afterStart?.State?.ExitCode) ? afterStart.State.ExitCode : result.exitCode ?? null;
      return {
        started: false, role: owned.role, state, exitCode,
        ...(processOutcome ? { processOutcome } : {}),
        ...(outputFailureCode ? { outputFailureCode } : {}),
      };
      }
      if (state !== "running") {
        if (result.commandFailed) fail(containerFailureCode({ stderr: result.stderr }));
        fail("chromium_smoke_docker_container_lifecycle_invalid");
      }
      if (result.commandFailed) fail(containerFailureCode({ stderr: result.stderr }));
      if (attachOutput) fail("chromium_smoke_docker_container_lifecycle_invalid");
      return { started: true, role: owned.role, state, exitCode: 0 };
    },

    async listNetworks() {
      const { stdout } = await invoke(["network", "ls", "--no-trunc", "--format={{json .}}"]);
      const rows = stdout.split(/\r?\n/u).filter(Boolean);
      if (rows.length > 10_000) fail("chromium_smoke_docker_output_limit_exceeded");
      const networks = [];
      for (const row of rows) {
        let listing;
        try { listing = JSON.parse(row); } catch { return fail("chromium_smoke_docker_inspect_invalid"); }
        if (typeof listing?.ID !== "string" || !safeId(listing.ID) || typeof listing.Name !== "string") fail("chromium_smoke_docker_inspect_invalid");
        if (networks.length >= 512) fail("chromium_smoke_docker_output_limit_exceeded");
        const inspected = await inspectRaw("network", listing.ID);
        networks.push({
          id: idFor("network", inspected), name: nameFor("network", inspected),
          subnets: Array.isArray(inspected?.IPAM?.Config)
            ? inspected.IPAM.Config.map((entry) => entry?.Subnet).filter((entry) => typeof entry === "string") : [],
        });
      }
      return networks;
    },

    async waitContainer(resource, { signal } = {}) {
      const owned = await ensureOwned(resource);
      if (owned.type !== "container") fail("chromium_smoke_docker_resource_type_invalid");
      const { stdout } = await invoke(["wait", owned.id], { signal });
      const codeText = stdout.trim();
      if (!/^(?:0|[1-9][0-9]{0,2})$/u.test(codeText)) fail("chromium_smoke_docker_wait_invalid");
      const afterWait = await inspectRaw("container", owned.id);
      if (idFor("container", afterWait) !== owned.id || labelsFor("container", afterWait)?.[RUN_LABEL] !== runId ||
          labelsFor("container", afterWait)?.[ROLE_LABEL] !== owned.role || nameFor("container", afterWait) !== owned.resourceName) fail("chromium_smoke_docker_ownership_mismatch");
      const state = afterWait?.State?.Status;
      if (state !== "exited" && state !== "dead") fail("chromium_smoke_docker_wait_invalid");
      return { exitCode: Number(codeText), state, role: owned.role, processOutcome: summarizeChromiumSmokeProcessOutcome(afterWait?.State) };
    },

    async readContainerOutput(resource) {
      const owned = await ensureOwned(resource);
      if (owned.type !== "container" || owned.role !== "browser") fail("chromium_smoke_docker_output_unavailable");
      const diagnostics = attachedOutputByContainerId.get(owned.id);
      if (!diagnostics) fail("chromium_smoke_docker_output_unavailable");
      return diagnostics.map((entry) => ({ ...entry }));
    },

    async stopContainer(resource) {
      const owned = await ensureOwned(resource);
      if (owned.type !== "container") fail("chromium_smoke_docker_resource_type_invalid");
      await invoke(["stop", "--time=2", owned.id]);
      const stopped = await inspectRaw("container", owned.id);
      if (idFor("container", stopped) !== owned.id || labelsFor("container", stopped)?.[RUN_LABEL] !== runId ||
          labelsFor("container", stopped)?.[ROLE_LABEL] !== owned.role || nameFor("container", stopped) !== owned.resourceName ||
          !["exited", "dead"].includes(stopped?.State?.Status)) {
        fail("chromium_smoke_docker_ownership_mismatch");
      }
      return { stopped: true, role: owned.role, state: stopped.State.Status };
    },

    async inspectResource(type, name) {
      const kind = resourceType(type);
      safeString(name, "chromium_smoke_docker_resource_invalid", 256);
      const expected = createChromiumSmokeResourceNames(runId);
      if (!Object.values(expected).includes(name)) fail("chromium_smoke_docker_resource_invalid");
      const value = await inspectRaw(kind, name);
      return projectInspection(kind, value);
    },

    async verifyResourceAbsent(resource) {
      const expected = expectedResourceDescriptor(resource, runId);
      let value;
      try {
        value = await inspectRaw(expected.type, expected.resourceName);
      } catch (error) {
        if (error instanceof Error && error.message === "chromium_smoke_docker_resource_absent") return { absent: true };
        throw error;
      }
      const labels = labelsFor(expected.type, value);
      if (nameFor(expected.type, value) !== expected.resourceName || labels?.[RUN_LABEL] !== runId || labels?.[ROLE_LABEL] !== expected.role) {
        fail("chromium_smoke_docker_ownership_mismatch");
      }
      return { absent: false, role: expected.role };
    },

    async removeOwnedResource(resource) {
      let owned;
      try {
        owned = await ensureOwned(resource);
      } catch (error) {
        if (error instanceof Error && error.message === "chromium_smoke_docker_resource_absent") return { absent: true };
        throw error;
      }
      const removeArgs = owned.type === "container" ? ["rm", "--force", owned.id] :
        owned.type === "network" ? ["network", "rm", owned.id] : ["image", "rm", owned.id];
      await invoke(removeArgs);
      return { removed: true, role: owned.role };
    },

    async createSentinel() {
      const name = `public-audit-smoke-sentinel-${runId}`;
      const { stdout } = await invoke(["network", "create", "--driver=bridge", "--internal", `--label=${SENTINEL_LABEL}=${SENTINEL_VALUE}`, name]);
      const id = stdout.trim();
      if (!safeId(id)) fail("chromium_smoke_docker_sentinel_id_invalid");
      await this.inspectSentinelById(id);
      return { created: true, name, id };
    },

    async inspectSentinelById(id) {
      if (!safeId(id)) fail("chromium_smoke_docker_sentinel_id_invalid");
      let inspected;
      try {
        inspected = await inspectRaw("network", id);
      } catch (error) {
        if (error instanceof Error && error.message === "chromium_smoke_docker_resource_absent") return { absent: true, id };
        throw error;
      }
      const labels = labelsFor("network", inspected);
      const expectedName = `public-audit-smoke-sentinel-${runId}`;
      if (idFor("network", inspected) !== id || nameFor("network", inspected) !== expectedName ||
          labels?.[SENTINEL_LABEL] !== SENTINEL_VALUE || labels?.[RUN_LABEL] !== undefined || labels?.[ROLE_LABEL] !== undefined) {
        fail("chromium_smoke_docker_sentinel_ownership_mismatch");
      }
      return { id, name: expectedName, sentinel: SENTINEL_VALUE };
    },

    async inspectSentinelByName(expectedName) {
      const expected = `public-audit-smoke-sentinel-${runId}`;
      if (expectedName !== expected) fail("chromium_smoke_docker_sentinel_ownership_mismatch");
      let inspected;
      try {
        inspected = await inspectRaw("network", expectedName);
      } catch (error) {
        if (error instanceof Error && error.message === "chromium_smoke_docker_resource_absent") return { absent: true };
        throw error;
      }
      const labels = labelsFor("network", inspected);
      const id = idFor("network", inspected);
      if (!safeId(id) || nameFor("network", inspected) !== expectedName || labels?.[SENTINEL_LABEL] !== SENTINEL_VALUE ||
          labels?.[RUN_LABEL] !== undefined || labels?.[ROLE_LABEL] !== undefined) {
        fail("chromium_smoke_docker_sentinel_ownership_mismatch");
      }
      return { absent: false, id, name: expectedName, sentinel: SENTINEL_VALUE };
    },

    async removeSentinelById(id) {
      await this.inspectSentinelById(id);
      await invoke(["network", "rm", id]);
      return { removed: true, id };
    },
  });
}

function createTmpfsArguments(tmpfs, role) {
  if (!Array.isArray(tmpfs) || tmpfs.length === 0) fail("chromium_smoke_docker_tmpfs_invalid");
  return tmpfs.map((entry) => {
    if (!entry || !["/tmp", "/tmp/public-audit-lab-v2", "/dev/shm"].includes(entry.target) ||
        !Number.isSafeInteger(entry.sizeBytes) || entry.sizeBytes < 1 || !Number.isSafeInteger(entry.mode)) {
      fail("chromium_smoke_docker_tmpfs_invalid");
    }
    if (entry.target === "/tmp/public-audit-lab-v2" &&
        (role !== "browser" || entry.uid !== 10001 || entry.gid !== 10001 || entry.mode !== 0o700)) {
      fail("chromium_smoke_docker_tmpfs_invalid");
    }
    const fields = ["rw", "noexec", "nosuid", `size=${entry.sizeBytes}`, `mode=${entry.mode.toString(8)}`];
    if (entry.uid !== undefined || entry.gid !== undefined) {
      if (!Number.isSafeInteger(entry.uid) || !Number.isSafeInteger(entry.gid)) fail("chromium_smoke_docker_tmpfs_invalid");
      fields.push(`uid=${entry.uid}`, `gid=${entry.gid}`);
    }
    return `--tmpfs=${entry.target}:${fields.join(",")}`;
  });
}

function createMountArguments(role, mounts, certificateDirectory, user) {
  if (!Array.isArray(mounts)) fail("chromium_smoke_docker_mount_invalid");
  const directory = certificateDirectory === undefined ? null : safeAbsolutePath(certificateDirectory, "chromium_smoke_docker_mount_invalid");
  const [fixtureUid, fixtureGid] = role === "fixture" ? parseUnprivilegedIdentity(user) : [10001, 10001];
  const expected = role === "fixture" ? [
    ["leaf.pem", "/run/public-audit-lab/leaf.pem", fixtureUid, fixtureGid, 0o444],
    ["leaf.key", "/run/public-audit-lab/leaf.key", fixtureUid, fixtureGid, 0o400],
  ] : role === "browser" ? [["ca.pem", "/run/public-audit-lab/ca.pem", 10001, 10001, 0o444]] : [];
  if (mounts.length !== expected.length) fail("chromium_smoke_docker_mount_invalid");
  return mounts.map((mount, index) => {
    const [filename, target, uid, gid, mode] = expected[index];
    if (!directory || mount.source !== `${directory}/${filename}` || mount.target !== target || mount.readOnly !== true ||
        mount.uid !== uid || mount.gid !== gid || mount.mode !== mode) fail("chromium_smoke_docker_mount_invalid");
    return `--mount=type=bind,source=${mount.source},target=${mount.target},readonly`;
  });
}

function parseUnprivilegedIdentity(user) {
  if (typeof user !== "string" || !/^([1-9][0-9]{0,4}):([1-9][0-9]{0,4})$/u.test(user)) fail("chromium_smoke_docker_container_plan_invalid");
  const uid = Number(user.split(":")[0]);
  const gid = Number(user.split(":")[1]);
  if (!Number.isSafeInteger(uid) || !Number.isSafeInteger(gid) || uid > 65534 || gid > 65534) fail("chromium_smoke_docker_container_plan_invalid");
  return [uid, gid];
}
