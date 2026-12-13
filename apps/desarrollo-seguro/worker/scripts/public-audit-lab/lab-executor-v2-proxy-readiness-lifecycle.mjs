import { performance } from "node:perf_hooks";
import { isDeepStrictEqual } from "node:util";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { verifyLabExecutorV2FixtureRuntimeInspection, verifyLabExecutorV2FixtureProxyReadyInspection } from "./lab-executor-v2-container-inspection.mjs";
import { isValidatedLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { startLabExecutorV2ContainerAttachUntilReady } from "./lab-executor-v2-fixture-attach-lifecycle.mjs";

const MAX_TIMEOUT_MS = 15_000;
const OPERATION_TIMEOUT_MS = 15_000;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const FAILURE_CODES = new Set([
  "proxy_readiness_aborted",
  "proxy_readiness_attach_failed",
  "proxy_readiness_cleanup_failed",
  "proxy_readiness_docker_client_invalid",
  "proxy_readiness_final_inspection_invalid",
  "proxy_readiness_preflight_invalid",
  "proxy_readiness_input_invalid",
  "proxy_readiness_preflight_invalid",
  "proxy_readiness_timeout",
]);

/** Starts only the verified proxy and returns a fresh fixture+proxy-ready receipt. */
export async function startLabExecutorV2ProxyReadinessLifecycle(input = {}) {
  const parsed = validateInput(input);
  if (!parsed) return failure("proxy_readiness_input_invalid");
  if (!isValidatedLabExecutorV2LocalDockerClient(parsed.dockerClient)) return failure("proxy_readiness_docker_client_invalid");

  const { runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory, fixtureStage, resources, dockerClient } = parsed;
  const { read, cleanupOwnedResources } = parsed.dependencies;
  const now = parsed.monotonicNow;
  const deadline = now() + parsed.timeoutMs;
  const controller = new globalThis.AbortController();
  let attachedProxyHandle;
  let cleanupPromise;
  let timer;
  let stage = "preflight";
  const onAbort = () => controller.abort();
  parsed.signal?.addEventListener("abort", onAbort, { once: true });
  if (parsed.signal?.aborted) controller.abort();
  timer = globalThis.setTimeout(() => controller.abort(), parsed.timeoutMs);

  const remaining = () => {
    const value = Math.floor(deadline - now());
    if (value <= 0) fail("proxy_readiness_timeout");
    if (controller.signal.aborted) fail(parsed.signal?.aborted ? "proxy_readiness_aborted" : "proxy_readiness_timeout");
    return Math.min(value, OPERATION_TIMEOUT_MS);
  };

  const cleanup = async (reasonCode) => {
    if (!cleanupPromise) {
      cleanupPromise = Promise.resolve().then(() => cleanupOwnedResources({
        runId,
        plan,
        resources,
        fixtureId: resourceId(resources, "fixture"),
        proxyId: resourceId(resources, "proxy"),
        reasonCode,
        timeoutMs: OPERATION_TIMEOUT_MS,
        preserveSentinel: false,
      })).catch(() => undefined);
    }
    const currentCleanup = cleanupPromise;
    const result = cleanupProjection(await currentCleanup);
    if (!result.cleanupComplete && cleanupPromise === currentCleanup) cleanupPromise = undefined;
    return result;
  };

  const inspectFixtureStage = async (timeoutMs) => {
    const snapshot = await read.inspectFixtureRuntime(readRequest(timeoutMs));
    const receipt = verifyLabExecutorV2FixtureRuntimeInspection({
      plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses,
      rawNetworks: snapshot?.rawNetworks, rawInspections: snapshot?.rawInspections,
    });
    if (!sameReceiptIdentity(receipt, fixtureStage.receipt, runId, "fixture-running-proxy-connected")) {
      fail("proxy_readiness_preflight_invalid");
    }
    return receipt;
  };

  const closeHandles = async (proxyHandle = attachedProxyHandle) => {
    let proxyClosed;
    let fixtureClosed;
    if (proxyHandle?.closeAfterCleanup) {
      try { proxyClosed = (await proxyHandle.closeAfterCleanup())?.closed === true; } catch { proxyClosed = false; }
    } else {
      const clean = await cleanup("proxy_readiness_cleanup_failed");
      proxyClosed = clean.cleanupComplete;
    }
    try { fixtureClosed = (await fixtureStage.handle.close())?.closed === true; } catch { fixtureClosed = false; }
    return proxyClosed && fixtureClosed
      ? Object.freeze({ closed: true })
      : Object.freeze({ closed: false, code: "proxy_readiness_cleanup_failed" });
  };

  try {
    throwIfAborted(controller.signal, parsed.signal, remaining);
    stage = "attach";
    const proxyId = resourceId(resources, "proxy");
    const attached = await parsed.startProxyAttach({
      dockerClient,
      runId,
      containerRole: "proxy",
      containerId: proxyId,
      signal: controller.signal,
      timeoutMs: remaining(),
      monotonicNow: now,
      inspectBeforeStart: ({ timeoutMs }) => inspectFixtureStage(Math.min(timeoutMs, remaining())),
      validateBeforeStart: (receipt) => sameReceiptIdentity(receipt, fixtureStage.receipt, runId, "fixture-running-proxy-connected"),
      cleanupOwnedResources: ({ reasonCode }) => cleanup(reasonCode),
    });
    if (!isRecord(attached) || attached.status !== "ready" || !isRecord(attached.handle) ||
        attached.handle.runId !== runId || attached.handle.containerRole !== "proxy" || attached.handle.containerId !== proxyId ||
        typeof attached.handle.closeAfterCleanup !== "function" || !attached.handle.health || !attached.handle.closed) {
      const safeResult = cleanupProjection(attached);
      const recoveryHandle = attached?.handle?.closeAfterCleanup ? createRecoveryHandle(runId, () => closeHandles(attached.handle)) : undefined;
      const fixtureClose = await fixtureStage.handle.close();
      if (fixtureClose?.closed === true && !attached?.handle) {
        return failure(mapAttachFailure(attached), { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false });
      }
      return failure(mapAttachFailure(attached), safeResult, recoveryHandle ?? createRecoveryHandle(runId, closeHandles));
    }
    attachedProxyHandle = attached.handle;

    stage = "final";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const finalSnapshot = await read.inspectFixtureProxyReady(readRequest(remaining()));
    const receipt = verifyLabExecutorV2FixtureProxyReadyInspection({
      plan, imageIds, fixtureIdentity, certificateDirectory, networkAddresses,
      rawNetworks: finalSnapshot?.rawNetworks, rawInspections: finalSnapshot?.rawInspections,
    });
    if (!sameReceiptIdentity(receipt, fixtureStage.receipt, runId, "fixture-proxy-ready", "fixture-running-proxy-connected")) {
      fail("proxy_readiness_final_inspection_invalid");
    }
    const handle = Object.freeze({ runId, close: () => closeHandles() });
    return Object.freeze({ status: "fixture-proxy-ready", receipt, handle });
  } catch (error) {
    const code = safeFailureCode(error, stage);
    const cleanupResult = await cleanup(code);
    const closeResult = await closeHandles(attachedProxyHandle);
    const complete = closeResult.closed;
    return failure(code, complete
      ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
      : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: cleanupResult.sentinelPreserved },
    complete ? undefined : createRecoveryHandle(runId, () => closeHandles(attachedProxyHandle)));
  } finally {
    globalThis.clearTimeout(timer);
    parsed.signal?.removeEventListener("abort", onAbort);
  }

  function readRequest(timeoutMs) {
    return Object.freeze({
      runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory,
      fixtureId: resourceId(resources, "fixture"), proxyId: resourceId(resources, "proxy"),
      fixtureNetworkId: networkId(resources, "fixture-network"), browserNetworkId: networkId(resources, "browser-network"),
      timeoutMs, signal: controller.signal,
    });
  }
}

function validateInput(input) {
  try {
    if (!isRecord(input) || !sameKeys(input, [
      "runId", "plan", "networkAddresses", "imageIds", "fixtureIdentity", "certificateDirectory", "fixtureStage", "resources",
      "dockerClient", "signal", "dependencies", "monotonicNow", "timeoutMs", "startProxyAttach",
    ]) || !RUN_ID_PATTERN.test(input.runId) || !isRecord(input.plan) ||
        !isDeepStrictEqual(input.plan, createLabExecutorV2NetworkPlan({ runId: input.runId })) ||
        !isRecord(input.networkAddresses) || input.networkAddresses.runId !== input.runId ||
        !isRecord(input.imageIds) || !sameKeys(input.imageIds, ["fixture", "proxy"]) ||
        !Object.values(input.imageIds).every((id) => typeof id === "string" && IMAGE_ID_PATTERN.test(id)) ||
        input.imageIds.fixture !== input.imageIds.proxy || !isRecord(input.fixtureIdentity) ||
        !sameKeys(input.fixtureIdentity, ["uid", "gid"]) || !Number.isSafeInteger(input.fixtureIdentity.uid) ||
        input.fixtureIdentity.uid < 1 || input.fixtureIdentity.uid > 65534 || !Number.isSafeInteger(input.fixtureIdentity.gid) ||
        input.fixtureIdentity.gid < 1 || input.fixtureIdentity.gid > 65534 || typeof input.certificateDirectory !== "string" ||
        !isRecord(input.fixtureStage) || input.fixtureStage.status !== "fixture-running-proxy-connected" ||
        !isRecord(input.fixtureStage.receipt) || input.fixtureStage.receipt.runId !== input.runId ||
        input.fixtureStage.receipt.phase !== "fixture-running-proxy-connected" || input.fixtureStage.receipt.valid !== true ||
        !isRecord(input.fixtureStage.handle) || input.fixtureStage.handle.runId !== input.runId || typeof input.fixtureStage.handle.close !== "function" ||
        !isRecord(input.resources) || !Array.isArray(input.resources.containers) || input.resources.containers.length !== 2 ||
        !Array.isArray(input.resources.networks) || input.resources.networks.length !== 2 || !isRecord(input.resources.sentinel) ||
        input.resources.sentinel.runId !== input.runId || input.resources.sentinel.role !== "sentinel" ||
        !isRecord(input.dependencies) || !sameKeys(input.dependencies, ["read", "cleanupOwnedResources"]) ||
        !isRecord(input.dependencies.read) || !sameKeys(input.dependencies.read, ["inspectFixtureRuntime", "inspectFixtureProxyReady"]) ||
        Object.values(input.dependencies.read).some((fn) => typeof fn !== "function") || typeof input.dependencies.cleanupOwnedResources !== "function" ||
        (input.signal !== undefined && !isAbortSignal(input.signal)) ||
        (input.monotonicNow !== undefined && typeof input.monotonicNow !== "function") ||
        !Number.isSafeInteger(input.timeoutMs ?? MAX_TIMEOUT_MS) || (input.timeoutMs ?? MAX_TIMEOUT_MS) < 1 ||
        (input.timeoutMs ?? MAX_TIMEOUT_MS) > MAX_TIMEOUT_MS ||
        (input.startProxyAttach !== undefined && typeof input.startProxyAttach !== "function")) return undefined;

    for (const role of ["fixture", "proxy"]) resourceId(input.resources, role);
    for (const role of ["fixture-network", "browser-network"]) networkId(input.resources, role);
    const roles = { fixture: input.plan.names.fixture, proxy: input.plan.names.proxy,
      "fixture-network": input.plan.names.fixtureNetwork, "browser-network": input.plan.names.browserNetwork };
    for (const [role, name] of Object.entries(roles)) {
      const rows = role.endsWith("network") ? input.resources.networks : input.resources.containers;
      const item = rows.find((row) => row?.role === role);
      if (!item || item.name !== name || item.runId !== input.runId) return undefined;
    }
    if (!DOCKER_ID_PATTERN.test(input.resources.sentinel.id) ||
        input.resources.sentinel.name !== `public-audit-v2-cleanup-sentinel-${input.runId}`) return undefined;

    return {
      ...input,
      monotonicNow: input.monotonicNow ?? (() => performance.now()),
      timeoutMs: input.timeoutMs ?? MAX_TIMEOUT_MS,
      startProxyAttach: input.startProxyAttach ?? startLabExecutorV2ContainerAttachUntilReady,
    };
  } catch { return undefined; }
}

function sameReceiptIdentity(actual, expected, runId, phase, expectedPhase = phase) {
  if (!isRecord(actual) || !isRecord(expected) || actual.valid !== true || expected.valid !== true ||
      actual.runId !== runId || expected.runId !== runId || actual.phase !== phase || expected.phase !== expectedPhase ||
      !Array.isArray(actual.containers) || !Array.isArray(expected.containers) || !Array.isArray(actual.networks) || !Array.isArray(expected.networks)) return false;
  const containers = (items) => items.map(({ role, id }) => ({ role, id })).sort((a, b) => a.role.localeCompare(b.role));
  const networks = (items) => items.map(({ name, id }) => ({ name, id })).sort((a, b) => a.name.localeCompare(b.name));
  return isDeepStrictEqual(containers(actual.containers), containers(expected.containers)) &&
    isDeepStrictEqual(networks(actual.networks), networks(expected.networks));
}

function resourceId(resources, role) {
  const row = resources?.containers?.find((item) => item?.role === role);
  if (!isRecord(row) || !DOCKER_ID_PATTERN.test(row.id)) fail("proxy_readiness_input_invalid");
  return row.id;
}

function networkId(resources, role) {
  const row = resources?.networks?.find((item) => item?.role === role);
  if (!isRecord(row) || !DOCKER_ID_PATTERN.test(row.id)) fail("proxy_readiness_input_invalid");
  return row.id;
}

function cleanupProjection(value) {
  return isRecord(value) && value.cleanupComplete === true && value.inventoryEmpty === true && value.sentinelPreserved === false
    ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
    : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: value?.sentinelPreserved !== false };
}

function failure(code, cleanup = undefined, handle = undefined) {
  const safeCode = FAILURE_CODES.has(code) ? code : "proxy_readiness_input_invalid";
  const projection = cleanupProjection(cleanup);
  return Object.freeze({ status: "failed", code: safeCode, cleanupComplete: projection.cleanupComplete,
    sentinelPreserved: projection.sentinelPreserved, ...(handle ? { handle } : {}) });
}

function createRecoveryHandle(runId, close) {
  return Object.freeze({ runId, close: async () => {
    try {
      const result = await close();
      return result?.closed === true ? Object.freeze({ closed: true }) : Object.freeze({ closed: false, code: "proxy_readiness_cleanup_failed" });
    } catch { return Object.freeze({ closed: false, code: "proxy_readiness_cleanup_failed" }); }
  } });
}

function mapAttachFailure(result) {
  if (result?.code === "proxy_attach_inspection_invalid") return "proxy_readiness_preflight_invalid";
  return result?.code === "proxy_attach_aborted" ? "proxy_readiness_aborted" :
    result?.code === "proxy_attach_timeout" ? "proxy_readiness_timeout" : "proxy_readiness_attach_failed";
}

function safeFailureCode(error, stage) {
  if (error?.message && FAILURE_CODES.has(error.message)) return error.message;
  if (stage === "preflight") return "proxy_readiness_preflight_invalid";
  if (stage === "attach") return "proxy_readiness_attach_failed";
  if (stage === "final") return "proxy_readiness_final_inspection_invalid";
  return "proxy_readiness_input_invalid";
}

function throwIfAborted(signal, externalSignal, remaining) {
  if (externalSignal?.aborted) fail("proxy_readiness_aborted");
  if (signal.aborted) fail("proxy_readiness_timeout");
  remaining();
}

function isAbortSignal(value) {
  return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" &&
    typeof value.removeEventListener === "function";
}
function sameKeys(value, expected) { return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort()); }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function fail(code) { throw new Error(code); }
