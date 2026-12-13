import { performance } from "node:perf_hooks";
import { clearTimeout, setTimeout } from "node:timers";
import { isDeepStrictEqual } from "node:util";
import { verifyLabExecutorV2PreStartInspections, verifyLabExecutorV2FixtureProxyReadyInspection } from "./lab-executor-v2-container-inspection.mjs";
import { isValidatedLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { verifyLabExecutorV2PreStartNetworkInspection } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2NetworkPlan } from "./lab-executor-v2-network-plan.mjs";
import { createLabExecutorV2DockerCreateArguments } from "./lab-executor-v2-docker-plan.mjs";

const MAX_TIMEOUT_MS = 15_000;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const FAILURE_CODES = new Set([
  "executor_create_aborted", "executor_create_cleanup_failed", "executor_create_docker_client_invalid",
  "executor_create_identity_invalid", "executor_create_input_invalid", "executor_create_preflight_invalid",
  "executor_create_timeout", "executor_create_inspection_invalid", "executor_create_failed",
]);

/** Creates one executor after fresh proxy readiness; it never starts or attaches it. */
export async function createLabExecutorV2ExecutorCreateLifecycle(input = {}) {
  const parsed = validateInput(input);
  if (!parsed) return failure("executor_create_input_invalid");
  if (!isValidatedLabExecutorV2LocalDockerClient(parsed.dockerClient)) return failure("executor_create_docker_client_invalid");

  const { runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory, fixtureProxyStage, resources, dockerClient } = parsed;
  const now = parsed.monotonicNow;
  const deadline = now() + parsed.timeoutMs;
  const controller = new globalThis.AbortController();
  let timer;
  let stage = "preflight";
  let createdId;
  let cleanupPromise;
  const onAbort = () => controller.abort();
  parsed.signal?.addEventListener("abort", onAbort, { once: true });
  if (parsed.signal?.aborted) controller.abort();
  timer = setTimeout(() => controller.abort(), parsed.timeoutMs);

  const remaining = () => {
    const value = Math.floor(deadline - now());
    if (value <= 0) fail("executor_create_timeout");
    if (controller.signal.aborted) fail(parsed.signal?.aborted ? "executor_create_aborted" : "executor_create_timeout");
    return Math.min(value, MAX_TIMEOUT_MS);
  };
  const allResources = () => ({
    ...resources,
    containers: [...resources.containers, ...(createdId ? [{ id: createdId, name: plan.names.executor, runId, role: "public-audit-executor-v2" }] : [])],
  });
  const cleanup = async (reasonCode) => {
    if (!cleanupPromise) cleanupPromise = Promise.resolve().then(() => parsed.dependencies.cleanupOwnedResources({
      runId, plan, resources: allResources(), reasonCode, timeoutMs: MAX_TIMEOUT_MS, preserveSentinel: false,
    })).catch(() => undefined);
    const result = cleanupProjection(await cleanupPromise);
    if (!result.cleanupComplete) cleanupPromise = undefined;
    return result;
  };
  const closePredecessor = async () => {
    try { return (await fixtureProxyStage.handle.close())?.closed === true; } catch { return false; }
  };
  const closeEverything = async (reasonCode) => {
    const cleaned = await cleanup(reasonCode);
    const predecessorClosed = await closePredecessor();
    return cleaned.cleanupComplete && predecessorClosed
      ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
      : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: cleaned.sentinelPreserved };
  };

  try {
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const before = await parsed.dependencies.read.inspectFixtureProxyReady(readRequest(remaining()));
    const beforeReceipt = verifyFixtureProxyReadySnapshot(before, parsed);
    if (!sameReceiptIdentity(beforeReceipt, fixtureProxyStage.receipt, runId)) fail("executor_create_preflight_invalid");

    stage = "create";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const args = createLabExecutorV2DockerCreateArguments({
      runId,
      image: parsed.image,
      imageId: imageIds.executor,
      browserNetwork: plan.names.browserNetwork,
      certificatePath: parsed.certificatePath,
      hostname: parsed.hostname,
      networkAddresses,
    });
    let output;
    try { output = await dockerClient.run(args, { timeoutMs: remaining(), signal: controller.signal }); }
    catch { fail(parsed.signal?.aborted ? "executor_create_aborted" : controller.signal.aborted ? "executor_create_timeout" : "executor_create_failed"); }
    if (!isRecord(output) || typeof output.stderr !== "string" || output.stderr !== "") fail("executor_create_identity_invalid");
    createdId = parseCreatedId(output.stdout);

    stage = "inspect";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const after = await parsed.dependencies.read.inspectPreStart(readRequest(remaining()));
    const rawNetworks = after?.rawNetworks;
    const rawInspections = after?.rawInspections;
    const networkInspection = verifyLabExecutorV2PreStartNetworkInspection(plan, rawNetworks, networkAddresses);
    const receipt = verifyLabExecutorV2PreStartInspections({
      plan, imageIds, fixtureIdentity, certificateDirectory, networkInspection, networkAddresses, rawInspections,
    });
    if (receipt.runId !== runId || receipt.executor.id !== createdId || receipt.executor.name !== plan.names.executor ||
        receipt.executor.imageId !== imageIds.executor || receipt.phase !== "pre-start-composite") fail("executor_create_inspection_invalid");
    const executorReceipt = Object.freeze({ valid: true, phase: "executor-created", runId, container: receipt.executor });
    const handle = Object.freeze({ runId, close: async () => {
      const closed = await closeEverything("executor_create_cleanup_failed");
      return closed.cleanupComplete ? Object.freeze({ closed: true }) : Object.freeze({ closed: false, code: "executor_create_cleanup_failed" });
    } });
    return Object.freeze({ status: "executor-created", receipt: executorReceipt, handle });
  } catch (error) {
    const code = safeFailureCode(error, stage);
    const cleanupResult = (stage === "preflight" && !createdId)
      ? await closePredecessor().then((closed) => closed ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false } : undefined)
      : await closeEverything(code);
    const recoveryHandle = cleanupResult?.cleanupComplete === true ? undefined
      : createRecoveryHandle(runId, () => closeEverything(code));
    return failure(code, cleanupResult, recoveryHandle);
  } finally {
    clearTimeout(timer);
    parsed.signal?.removeEventListener("abort", onAbort);
  }

  function readRequest(timeoutMs) {
    return Object.freeze({ runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory,
      fixtureId: resourceId(resources, "fixture"), proxyId: resourceId(resources, "proxy"),
      fixtureNetworkId: networkId(resources, "fixture-network"), browserNetworkId: networkId(resources, "browser-network"),
      ...(createdId ? { executorId: createdId } : {}), timeoutMs, signal: controller.signal });
  }
}

function validateInput(input) {
  try {
    if (!isRecord(input) || !sameKeys(input, ["runId", "plan", "networkAddresses", "imageIds", "fixtureIdentity", "certificateDirectory",
      "certificatePath", "image", "hostname", "fixtureProxyStage", "resources", "dockerClient", "dependencies", "signal", "monotonicNow", "timeoutMs"]) ||
        !RUN_ID_PATTERN.test(input.runId) || !isDeepStrictEqual(input.plan, createLabExecutorV2NetworkPlan({ runId: input.runId })) ||
        !isRecord(input.networkAddresses) || input.networkAddresses.runId !== input.runId || !isRecord(input.imageIds) ||
        !sameKeys(input.imageIds, ["fixture", "proxy", "executor"]) || !Object.values(input.imageIds).every((id) => IMAGE_ID_PATTERN.test(id)) ||
        !isRecord(input.fixtureIdentity) || !sameKeys(input.fixtureIdentity, ["uid", "gid"]) ||
        !Number.isSafeInteger(input.fixtureIdentity.uid) || !Number.isSafeInteger(input.fixtureIdentity.gid) ||
        typeof input.certificateDirectory !== "string" || typeof input.certificatePath !== "string" ||
        typeof input.image !== "string" || typeof input.hostname !== "string" ||
        !isRecord(input.fixtureProxyStage) || input.fixtureProxyStage.status !== "fixture-proxy-ready" ||
        !isRecord(input.fixtureProxyStage.receipt) || input.fixtureProxyStage.receipt.phase !== "fixture-proxy-ready" ||
        input.fixtureProxyStage.receipt.runId !== input.runId || input.fixtureProxyStage.receipt.valid !== true ||
        !isRecord(input.fixtureProxyStage.handle) || input.fixtureProxyStage.handle.runId !== input.runId || typeof input.fixtureProxyStage.handle.close !== "function" ||
        !isRecord(input.resources) || !Array.isArray(input.resources.containers) || input.resources.containers.length !== 2 ||
        !Array.isArray(input.resources.networks) || input.resources.networks.length !== 2 || !isRecord(input.resources.sentinel) ||
        input.resources.sentinel.runId !== input.runId || !isRecord(input.dependencies) ||
        !sameKeys(input.dependencies, ["read", "cleanupOwnedResources"]) || !isRecord(input.dependencies.read) ||
        !sameKeys(input.dependencies.read, ["inspectFixtureProxyReady", "inspectPreStart"]) ||
        Object.values(input.dependencies.read).some((fn) => typeof fn !== "function") || typeof input.dependencies.cleanupOwnedResources !== "function" ||
        (input.signal !== undefined && !isAbortSignal(input.signal)) ||
        (input.monotonicNow !== undefined && typeof input.monotonicNow !== "function") ||
        !Number.isSafeInteger(input.timeoutMs ?? MAX_TIMEOUT_MS) || (input.timeoutMs ?? MAX_TIMEOUT_MS) < 1 || (input.timeoutMs ?? MAX_TIMEOUT_MS) > MAX_TIMEOUT_MS) return undefined;
    for (const role of ["fixture", "proxy"]) resourceId(input.resources, role);
    for (const role of ["fixture-network", "browser-network"]) networkId(input.resources, role);
    if (!DOCKER_ID_PATTERN.test(input.resources.sentinel.id) || input.resources.sentinel.role !== "sentinel") return undefined;
    return { ...input, timeoutMs: input.timeoutMs ?? MAX_TIMEOUT_MS, monotonicNow: input.monotonicNow ?? (() => performance.now()) };
  } catch { return undefined; }
}

function verifyFixtureProxyReadySnapshot(snapshot, input) {
  if (!isRecord(snapshot) || !Array.isArray(snapshot.rawNetworks) || !isRecord(snapshot.rawInspections) || !sameKeys(snapshot.rawInspections, ["fixture", "proxy"])) fail("executor_create_preflight_invalid");
  const receipt = verifyLabExecutorV2FixtureProxyReadyInspection({
    plan: input.plan, imageIds: { fixture: input.imageIds.fixture, proxy: input.imageIds.proxy }, fixtureIdentity: input.fixtureIdentity,
    certificateDirectory: input.certificateDirectory, networkAddresses: input.networkAddresses,
    rawNetworks: snapshot.rawNetworks, rawInspections: snapshot.rawInspections,
  });
  assertResourceIdentity(receipt, input.resources, input.runId);
  return receipt;
}

function assertResourceIdentity(receipt, resources, runId) {
  if (receipt.runId !== runId || receipt.phase !== "fixture-proxy-ready" || receipt.valid !== true) fail("executor_create_preflight_invalid");
  for (const role of ["fixture", "proxy"]) {
    const expected = resources.containers.find((item) => item.role === role);
    const actual = receipt.containers.find((item) => item.role === role);
    if (!expected || !actual || expected.id !== actual.id || expected.name !== actual.name) fail("executor_create_preflight_invalid");
  }
  for (const role of ["fixture-network", "browser-network"]) {
    const expected = resources.networks.find((item) => item.role === role);
    const actual = receipt.networks.find((item) => item.name === expected?.name);
    if (!expected || !actual || expected.id !== actual.id) fail("executor_create_preflight_invalid");
  }
}

function sameReceiptIdentity(actual, expected, runId) {
  return actual?.runId === runId && expected?.runId === runId && actual?.phase === "fixture-proxy-ready" &&
    expected?.phase === "fixture-proxy-ready" && actual?.valid === true && expected?.valid === true &&
    isDeepStrictEqual(identity(actual), identity(expected));
}
function identity(receipt) {
  return { containers: receipt.containers.map(({ role, id }) => ({ role, id })).sort((a, b) => a.role.localeCompare(b.role)),
    networks: receipt.networks.map(({ name, id }) => ({ name, id })).sort((a, b) => a.name.localeCompare(b.name)) };
}
function parseCreatedId(output) {
  if (typeof output !== "string") fail("executor_create_identity_invalid");
  const id = output.endsWith("\n") ? output.slice(0, -1) : output;
  if (!DOCKER_ID_PATTERN.test(id)) fail("executor_create_identity_invalid");
  return id;
}
function resourceId(resources, role) { const item = resources.containers.find((row) => row.role === role); if (!DOCKER_ID_PATTERN.test(item?.id ?? "")) fail("executor_create_input_invalid"); return item.id; }
function networkId(resources, role) { const item = resources.networks.find((row) => row.role === role); if (!DOCKER_ID_PATTERN.test(item?.id ?? "")) fail("executor_create_input_invalid"); return item.id; }
function cleanupProjection(value) { return isRecord(value) && value.cleanupComplete === true && value.inventoryEmpty === true && value.sentinelPreserved === false
  ? { cleanupComplete: true, inventoryEmpty: true, sentinelPreserved: false }
  : { cleanupComplete: false, inventoryEmpty: false, sentinelPreserved: value?.sentinelPreserved !== false }; }
function failure(code, cleanup = undefined, handle = undefined) { const safe = FAILURE_CODES.has(code) ? code : "executor_create_input_invalid"; const p = cleanupProjection(cleanup);
  return Object.freeze({ status: "failed", code: safe, cleanupComplete: p.cleanupComplete, sentinelPreserved: p.sentinelPreserved, ...(handle ? { handle } : {}) }); }
function createRecoveryHandle(runId, close) { return Object.freeze({ runId, close: async () => {
  try { const result = await close(); return result?.cleanupComplete === true
    ? Object.freeze({ closed: true }) : Object.freeze({ closed: false, code: "executor_create_cleanup_failed" }); }
  catch { return Object.freeze({ closed: false, code: "executor_create_cleanup_failed" }); }
} }); }
function safeFailureCode(error, stage) { if (FAILURE_CODES.has(error?.message)) return error.message;
  if (stage === "preflight") return "executor_create_preflight_invalid";
  if (stage === "create") return "executor_create_failed";
  if (stage === "inspect") return "executor_create_inspection_invalid";
  return "executor_create_input_invalid"; }
function throwIfAborted(controllerSignal, signal, remaining) { remaining(); if (controllerSignal.aborted || signal?.aborted) fail(signal?.aborted ? "executor_create_aborted" : "executor_create_timeout"); }
function isAbortSignal(value) { return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" && typeof value.removeEventListener === "function"; }
function sameKeys(value, expected) { return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort()); }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function fail(code) { throw new Error(code); }
