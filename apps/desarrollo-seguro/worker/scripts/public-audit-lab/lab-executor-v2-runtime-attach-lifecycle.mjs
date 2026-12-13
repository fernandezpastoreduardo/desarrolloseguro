import { Buffer } from "node:buffer";
import { performance } from "node:perf_hooks";
import { clearTimeout, setTimeout } from "node:timers";
import { isDeepStrictEqual } from "node:util";
import { verifyLabExecutorV2ContainerInspections, verifyLabExecutorV2PreStartInspections } from "./lab-executor-v2-container-inspection.mjs";
import { isValidatedLabExecutorV2LocalDockerClient } from "./lab-executor-v2-local-docker-client.mjs";
import { createLabExecutorV2NetworkPlan, verifyLabExecutorV2NetworkInspection, verifyLabExecutorV2PreStartNetworkInspection } from "./lab-executor-v2-network-plan.mjs";

const MAX_TIMEOUT_MS = 15_000;
const MAX_TOP_BYTES = 16 * 1024;
const CONTAINER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const IMAGE_ID_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const WRAPPER_SCRIPT = "scripts/public-audit-lab/lab-capture-nss-entrypoint-v2.mjs";
const SESSION_SCRIPT = "apps/desarrollo-seguro/worker/dist/public-audit-capture-session-executor-entrypoint-v2.js";
const FAILURES = new Set([
  "executor_runtime_attach_aborted", "executor_runtime_attach_cleanup_failed", "executor_runtime_attach_docker_client_invalid",
  "executor_runtime_attach_input_invalid", "executor_runtime_attach_inspection_invalid", "executor_runtime_attach_preflight_invalid",
  "executor_runtime_attach_process_failed", "executor_runtime_attach_process_unavailable", "executor_runtime_attach_timeout",
]);

/** Attaches the already-created executor and proves its blocked runtime without sending protocol bytes. */
export async function createLabExecutorV2ExecutorRuntimeAttachLifecycle(input = {}) {
  const parsed = validateInput(input);
  if (!parsed) return failure("executor_runtime_attach_input_invalid");
  if (!isValidatedLabExecutorV2LocalDockerClient(parsed.dockerClient)) return failure("executor_runtime_attach_docker_client_invalid");

  const { runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory, executorStage, resources, dockerClient } = parsed;
  const executorId = resourceId(resources, "public-audit-executor-v2");
  const executorName = plan.names.executor;
  const deadline = parsed.monotonicNow() + parsed.timeoutMs;
  const controller = new globalThis.AbortController();
  let child;
  let childClosed = false;
  let expectedChildClose = false;
  let processFailure = false;
  let childObservers;
  let processTaken = false;
  let cleanupPromise;
  let stage = "preflight";
  const onAbort = () => controller.abort();
  parsed.signal?.addEventListener("abort", onAbort, { once: true });
  if (parsed.signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), parsed.timeoutMs);

  const remaining = () => {
    const remainingMs = Math.floor(deadline - parsed.monotonicNow());
    if (remainingMs <= 0) fail("executor_runtime_attach_timeout");
    if (controller.signal.aborted) fail(parsed.signal?.aborted ? "executor_runtime_attach_aborted" : "executor_runtime_attach_timeout");
    return Math.min(remainingMs, MAX_TIMEOUT_MS);
  };

  const closeChild = async () => {
    if (!child || childClosed) return true;
    expectedChildClose = true;
    try { if (!child.stdin.writableEnded) child.stdin.end(); } catch { return false; }
    try { child.kill("SIGTERM"); } catch { return false; }
    if (childClosed) return true;
    return new Promise((resolve) => {
      let timeout;
      const finish = (closed) => {
        if (timeout !== undefined) clearTimeout(timeout);
        child.removeListener("close", onClose);
        resolve(closed);
      };
      const onClose = () => finish(true);
      child.once("close", onClose);
      timeout = setTimeout(() => {
        try { child.kill("SIGKILL"); } catch { /* The scoped container cleanup has already been confirmed. */ }
        finish(childClosed);
      }, 1_000);
      if (childClosed) finish(true);
    });
  };

  const cleanup = async () => {
    if (!cleanupPromise) cleanupPromise = Promise.resolve().then(() => executorStage.handle.close()).catch(() => undefined);
    const current = cleanupPromise;
    const result = await current;
    if (result?.closed !== true) {
      if (cleanupPromise === current) cleanupPromise = undefined;
      return false;
    }
    return closeChild();
  };

  const recoveryHandle = () => Object.freeze({ runId, close: async () => {
    try {
      return await cleanup()
        ? Object.freeze({ closed: true })
        : Object.freeze({ closed: false, code: "executor_runtime_attach_cleanup_failed" });
    } catch { return Object.freeze({ closed: false, code: "executor_runtime_attach_cleanup_failed" }); }
  } });

  try {
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const preStartSnapshot = await parsed.dependencies.read.inspectPreStart(readRequest(remaining()));
    const preStartReceipt = verifyPreStartSnapshot(preStartSnapshot, parsed);
    if (!sameCreatedExecutor(preStartReceipt.executor, executorStage.receipt.container, executorId, executorName, imageIds.executor)) {
      fail("executor_runtime_attach_preflight_invalid");
    }
    throwIfAborted(controller.signal, parsed.signal, remaining);
    stage = "attach";
    try { child = dockerClient.spawnAttachedOpenStdin(executorId); }
    catch (error) {
      child = error?.unusableChild;
      if (isAttachChild(child)) childObservers = attachChildObservers(child);
      fail("executor_runtime_attach_process_failed");
    }
    if (!isAttachChild(child)) {
      child = child?.unusableChild ?? child;
      fail("executor_runtime_attach_process_failed");
    }
    childObservers = attachChildObservers(child);
    if (child.stdin.writableEnded) fail("executor_runtime_attach_process_failed");
    throwIfProcessFailed();

    stage = "inspect";
    throwIfAborted(controller.signal, parsed.signal, remaining);
    const runtimeSnapshot = await parsed.dependencies.read.inspectRuntime(readRequest(remaining()));
    throwIfProcessFailed();
    const runtimeReceipt = verifyRuntimeSnapshot(runtimeSnapshot, parsed, executorId, executorName);
    const top = await dockerClient.run(["top", executorId, "-eo", "pid,comm,args"], { timeoutMs: remaining(), signal: controller.signal });
    throwIfProcessFailed();
    if (!isRecord(top) || top.stderr !== "" || !verifyLabExecutorV2ExecutorProcesses(top.stdout, runtimeSnapshot.rawInspections.executor[0]?.State?.Pid)) {
      fail("executor_runtime_attach_inspection_invalid");
    }
    const receipt = Object.freeze({
      valid: true,
      phase: "runtime-attached",
      runId,
      executor: runtimeReceipt.containers.find(({ role }) => role === "public-audit-executor-v2"),
      executorPidVerified: true,
      processesVerified: true,
      chromiumAbsent: true,
    });
    const handle = Object.freeze({
      ...recoveryHandle(),
      takeAttachedProcess: () => {
        if (!child || childClosed || processTaken) fail("executor_runtime_attach_process_unavailable");
        processTaken = true;
        for (const [stream, event, listener] of childObservers.streamListeners) stream.removeListener(event, listener);
        return child;
      },
    });
    return Object.freeze({ status: "runtime-attached", receipt, handle });
  } catch (error) {
    const code = safeCode(error, stage);
    const cleaned = await cleanup();
    return failure(code, cleaned, cleaned ? undefined : recoveryHandle());
  } finally {
    clearTimeout(timer);
    parsed.signal?.removeEventListener("abort", onAbort);
  }

  function readRequest(timeoutMs) {
    return Object.freeze({ runId, plan, networkAddresses, imageIds, fixtureIdentity, certificateDirectory,
      fixtureId: resourceId(resources, "fixture"), proxyId: resourceId(resources, "proxy"), executorId,
      fixtureNetworkId: networkId(resources, "fixture-network"), browserNetworkId: networkId(resources, "browser-network"),
      timeoutMs, signal: controller.signal });
  }

  function attachChildObservers(attachedChild) {
    const streamListeners = [];
    attachedChild.once("error", () => { processFailure = true; });
    attachedChild.once("close", () => { childClosed = true; if (!expectedChildClose) processFailure = true; });
    for (const stream of [attachedChild.stdout, attachedChild.stderr]) {
      const onData = (chunk) => { if (!(chunk instanceof Uint8Array) || chunk.byteLength > 0) processFailure = true; };
      stream.on("data", onData);
      stream.once("error", () => { processFailure = true; });
      streamListeners.push([stream, "data", onData]);
    }
    attachedChild.stdin.once("error", () => { processFailure = true; });
    return { streamListeners };
  }

  function throwIfProcessFailed() {
    if (processFailure || childClosed) fail("executor_runtime_attach_process_failed");
  }
}

function verifyPreStartSnapshot(snapshot, input) {
  if (!isRecord(snapshot) || !Array.isArray(snapshot.rawNetworks) || !isRecord(snapshot.rawInspections) ||
      !sameKeys(snapshot.rawInspections, ["fixture", "proxy", "executor"])) fail("executor_runtime_attach_preflight_invalid");
  try {
    const networkInspection = verifyLabExecutorV2PreStartNetworkInspection(input.plan, snapshot.rawNetworks, input.networkAddresses);
    const receipt = verifyLabExecutorV2PreStartInspections({ ...input, networkInspection, rawInspections: snapshot.rawInspections });
    if (receipt.runId !== input.runId || receipt.phase !== "pre-start-composite") fail("executor_runtime_attach_preflight_invalid");
    assertResources(receipt, input.resources, input.runId);
    return receipt;
  } catch (error) {
    if (error?.message === "executor_runtime_attach_preflight_invalid") throw error;
    fail("executor_runtime_attach_preflight_invalid");
  }
}

function verifyRuntimeSnapshot(snapshot, input, executorId, executorName) {
  if (!isRecord(snapshot) || !Array.isArray(snapshot.rawNetworks) || !isRecord(snapshot.rawInspections) ||
      !sameKeys(snapshot.rawInspections, ["fixture", "proxy", "executor"])) fail("executor_runtime_attach_inspection_invalid");
  try {
    const networkInspection = verifyLabExecutorV2NetworkInspection(input.plan, snapshot.rawNetworks, input.networkAddresses);
    const receipt = verifyLabExecutorV2ContainerInspections({ ...input, networkInspection, rawInspections: snapshot.rawInspections });
    if (receipt.runId !== input.runId || receipt.valid !== true) fail("executor_runtime_attach_inspection_invalid");
    const executor = receipt.containers.find(({ role }) => role === "public-audit-executor-v2");
    if (!executor || executor.id !== executorId || executor.name !== executorName || executor.state !== "running") {
      fail("executor_runtime_attach_inspection_invalid");
    }
    assertResources(receipt, input.resources, input.runId);
    const pid = snapshot.rawInspections.executor[0]?.State?.Pid;
    if (!Number.isSafeInteger(pid) || pid < 1) fail("executor_runtime_attach_inspection_invalid");
    return receipt;
  } catch (error) {
    if (error?.message === "executor_runtime_attach_inspection_invalid") throw error;
    fail("executor_runtime_attach_inspection_invalid");
  }
}

export function verifyLabExecutorV2ExecutorProcesses(output, wrapperPid) {
  if (typeof output !== "string" || Buffer.byteLength(output, "utf8") > MAX_TOP_BYTES || /[\0\r]/u.test(output)) return false;
  const lines = output.trimEnd().split("\n");
  if (lines.length !== 3 || !/^PID\s+COMMAND\s+COMMAND$/u.test(lines[0].trim())) return false;
  const rows = lines.slice(1).map((line) => {
    const match = /^\s*([1-9][0-9]*)\s+(\S+)\s+(.+?)\s*$/u.exec(line);
    if (!match) return undefined;
    const pid = Number(match[1]);
    const args = match[3].trim().split(/\s+/u);
    if (!Number.isSafeInteger(pid) || pid < 1 || match[2] !== "node" || args.length !== 2 || baseName(args[0]) !== "node") return undefined;
    return { pid, script: args[1] };
  });
  if (!rows.every(Boolean)) return false;
  const wrapper = rows.filter(({ script }) => script === WRAPPER_SCRIPT);
  const session = rows.filter(({ script }) => script === SESSION_SCRIPT);
  return wrapper.length === 1 && session.length === 1 && wrapper[0].pid === wrapperPid && session[0].pid !== wrapper[0].pid;
}

function validateInput(input) {
  try {
    if (!isRecord(input) || !sameKeys(input, ["runId", "plan", "networkAddresses", "imageIds", "fixtureIdentity", "certificateDirectory",
      "executorStage", "resources", "dockerClient", "signal", "monotonicNow", "timeoutMs", "dependencies"]) ||
        !RUN_ID_PATTERN.test(input.runId) || !isDeepStrictEqual(input.plan, createLabExecutorV2NetworkPlan({ runId: input.runId })) ||
        !isRecord(input.networkAddresses) || input.networkAddresses.runId !== input.runId || !isRecord(input.imageIds) ||
        !sameKeys(input.imageIds, ["fixture", "proxy", "executor"]) || !Object.values(input.imageIds).every((id) => typeof id === "string" && IMAGE_ID_PATTERN.test(id)) ||
        !isRecord(input.fixtureIdentity) || !Number.isSafeInteger(input.fixtureIdentity.uid) || !Number.isSafeInteger(input.fixtureIdentity.gid) ||
        typeof input.certificateDirectory !== "string" || !input.certificateDirectory.startsWith("/") || /[\0\r\n]/u.test(input.certificateDirectory) ||
        !isRecord(input.executorStage) || input.executorStage.status !== "executor-created" ||
        !isRecord(input.executorStage.receipt) || input.executorStage.receipt.phase !== "executor-created" || input.executorStage.receipt.runId !== input.runId ||
        input.executorStage.receipt.valid !== true || !isRecord(input.executorStage.receipt.container) ||
        !isRecord(input.executorStage.handle) || input.executorStage.handle.runId !== input.runId || typeof input.executorStage.handle.close !== "function" ||
        !isRecord(input.resources) || !Array.isArray(input.resources.containers) || input.resources.containers.length !== 3 ||
        !Array.isArray(input.resources.networks) || input.resources.networks.length !== 2 || !isRecord(input.resources.sentinel) ||
        input.resources.sentinel.runId !== input.runId || input.resources.sentinel.role !== "sentinel" ||
        !isRecord(input.dependencies) || !sameKeys(input.dependencies, ["read"]) || !isRecord(input.dependencies.read) ||
        !sameKeys(input.dependencies.read, ["inspectPreStart", "inspectRuntime"]) || Object.values(input.dependencies.read).some((fn) => typeof fn !== "function") ||
        (input.signal !== undefined && !isAbortSignal(input.signal)) ||
        (input.monotonicNow !== undefined && typeof input.monotonicNow !== "function") ||
        !Number.isSafeInteger(input.timeoutMs ?? MAX_TIMEOUT_MS) || (input.timeoutMs ?? MAX_TIMEOUT_MS) < 1 || (input.timeoutMs ?? MAX_TIMEOUT_MS) > MAX_TIMEOUT_MS) return undefined;
    if (!sameResourceRows(input.resources.containers, ["fixture", "proxy", "public-audit-executor-v2"]) ||
        !sameResourceRows(input.resources.networks, ["fixture-network", "browser-network"])) return undefined;
    for (const resource of [...input.resources.containers, ...input.resources.networks, input.resources.sentinel]) {
      if (resource.runId !== input.runId || !CONTAINER_ID_PATTERN.test(resource.id)) return undefined;
    }
    const executor = input.executorStage.receipt.container;
    const owned = input.resources.containers.find(({ role }) => role === "public-audit-executor-v2");
    if (!owned || typeof executor.id !== "string" || !CONTAINER_ID_PATTERN.test(executor.id) || typeof executor.name !== "string" ||
        executor.imageId !== input.imageIds.executor ||
        executor.state !== "created" || executor.endpointAttached !== false || executor.publishedPorts !== false) return undefined;
    return { ...input, timeoutMs: input.timeoutMs ?? MAX_TIMEOUT_MS, monotonicNow: input.monotonicNow ?? (() => performance.now()) };
  } catch { return undefined; }
}

function assertResources(receipt, resources, runId) {
  if (!isRecord(receipt) || receipt.runId !== runId) fail("executor_runtime_attach_inspection_invalid");
  const containers = receipt.phase === "pre-start-composite" ? [...receipt.containers, receipt.executor] : receipt.containers;
  for (const role of ["fixture", "proxy", "public-audit-executor-v2"]) {
    const expected = resources.containers.find((item) => item.role === role);
    const actual = containers.find((item) => item.role === role);
    if (!expected || !actual || expected.id !== actual.id || expected.name !== actual.name) fail("executor_runtime_attach_inspection_invalid");
  }
  const observedNetworkIds = new Map();
  for (const container of containers) for (const network of container.networks ?? []) {
    const previous = observedNetworkIds.get(network.name);
    if (previous && previous !== network.networkId) fail("executor_runtime_attach_inspection_invalid");
    observedNetworkIds.set(network.name, network.networkId);
  }
  for (const row of resources.networks) {
    const actual = receipt.phase === "pre-start-composite"
      ? receipt.networkInspection.networks.find((item) => item.name === row.name)?.id
      : observedNetworkIds.get(row.name);
    if (actual !== row.id) fail("executor_runtime_attach_inspection_invalid");
  }
}

function sameCreatedExecutor(actual, expected, id, name, imageId) {
  return actual?.id === id && expected?.id === id && actual?.name === name && expected?.name === name &&
    actual?.imageId === imageId && expected?.imageId === imageId && actual?.state === "created" &&
    expected?.state === "created" && actual?.endpointAttached === false && expected?.endpointAttached === false &&
    actual?.publishedPorts === false && expected?.publishedPorts === false;
}

function sameResourceRows(rows, roles) {
  return rows.length === roles.length && new Set(rows.map(({ role }) => role)).size === roles.length &&
    roles.every((role) => rows.some((row) => row.role === role && typeof row.name === "string"));
}
function resourceId(resources, role) { const row = resources.containers.find((item) => item.role === role); return row?.id; }
function networkId(resources, role) { const row = resources.networks.find((item) => item.role === role); return row?.id; }
function baseName(value) { return value.slice(value.lastIndexOf("/") + 1); }
function isAbortSignal(value) { return isRecord(value) && typeof value.aborted === "boolean" && typeof value.addEventListener === "function" && typeof value.removeEventListener === "function"; }
function isAttachChild(value) { return isRecord(value) && isWritable(value.stdin) && value.stdin.writableEnded === false &&
  isReadable(value.stdout) && isReadable(value.stderr) && typeof value.on === "function" && typeof value.once === "function" &&
  typeof value.removeListener === "function" && typeof value.kill === "function"; }
function isReadable(value) { return value !== null && typeof value === "object" && typeof value.on === "function" && typeof value.once === "function"; }
function isWritable(value) { return isReadable(value) && typeof value.end === "function"; }
function sameKeys(value, expected) { return isRecord(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort()); }
function isRecord(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function throwIfAborted(controllerSignal, signal, remaining) { remaining(); if (controllerSignal.aborted || signal?.aborted) fail(signal?.aborted ? "executor_runtime_attach_aborted" : "executor_runtime_attach_timeout"); }
function fail(code) { throw new Error(code); }
function safeCode(error, stage) { if (FAILURES.has(error?.message)) return error.message;
  if (stage === "preflight") return "executor_runtime_attach_preflight_invalid";
  if (stage === "attach") return "executor_runtime_attach_process_failed";
  if (stage === "inspect") return "executor_runtime_attach_inspection_invalid";
  return "executor_runtime_attach_input_invalid"; }
function failure(code, cleanupComplete, handle) { const safe = FAILURES.has(code) ? code : "executor_runtime_attach_input_invalid";
  return Object.freeze({ status: "failed", code: safe, cleanupComplete: cleanupComplete === true, sentinelPreserved: cleanupComplete !== true, ...(handle ? { handle } : {}) }); }
