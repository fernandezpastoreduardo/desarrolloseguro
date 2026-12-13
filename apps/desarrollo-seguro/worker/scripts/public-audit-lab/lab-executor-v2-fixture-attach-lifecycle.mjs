import { performance } from "node:perf_hooks";
import { clearTimeout, setTimeout } from "node:timers";
import { createLabExecutorV2ReadinessMarkerParser } from "./lab-executor-v2-readiness-parser.mjs";

const RUN_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const DOCKER_ID_PATTERN = /^[0-9a-f]{64}$/u;
const MAX_TIMEOUT_MS = 15_000;
const CLEANUP_OPERATION_TIMEOUT_MS = 15_000;
const LOCAL_CHILD_TERM_GRACE_MS = 500;
const LOCAL_CHILD_CLOSE_GRACE_MS = 1_000;
const FAILURE_STAGES = new Set([
  "aborted", "cleanup_failed", "inspection_invalid", "marker_invalid", "process_failed", "timeout", "input_invalid",
]);

/** Starts only the owned fixture and resolves after exact readiness with its live attach handle. */
export async function startLabExecutorV2FixtureAttachUntilReady(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("fixture_attach_input_invalid");
  const { fixtureId, inspectSupportCreated, ...shared } = input;
  if (typeof inspectSupportCreated !== "function" || !DOCKER_ID_PATTERN.test(fixtureId ?? "")) fail("fixture_attach_input_invalid");
  return startLabExecutorV2ContainerAttachUntilReady({
    ...shared,
    containerRole: "fixture",
    containerId: fixtureId,
    inspectBeforeStart: inspectSupportCreated,
    validateBeforeStart: (receipt, runId, containerId) => isSupportCreatedReceipt(receipt, runId, containerId),
  });
}

/** Starts one owned V2 container and waits for its role-specific readiness marker. */
export async function startLabExecutorV2ContainerAttachUntilReady({
  dockerClient,
  runId,
  containerRole,
  containerId,
  inspectBeforeStart,
  validateBeforeStart,
  cleanupOwnedResources,
  signal,
  timeoutMs = MAX_TIMEOUT_MS,
  monotonicNow = () => performance.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  validateInput({ dockerClient, runId, containerRole, containerId, inspectBeforeStart, validateBeforeStart, cleanupOwnedResources, signal, timeoutMs, monotonicNow, setTimer, clearTimer });
  const attachCode = (stage) => `${containerRole}_attach_${stage}`;
  const deadline = monotonicNow() + timeoutMs;
  let child;
  let parser;
  let startupTimer;
  let failedCode;
  let ready = false;
  let stderrEnded = false;
  let startAttempted = false;
  let closed = false;
  let expectedClose = false;
  let cleanupPromise;
  let childTerminationPromise;
  let terminalListenersAttached = false;
  let resolveStartup;
  let resolveHealth;
  let resolveClosed;
  let healthSettled = false;
  const startup = new Promise((resolve) => { resolveStartup = resolve; });
  const health = new Promise((resolve) => { resolveHealth = resolve; });
  const closedStatus = new Promise((resolve) => { resolveClosed = resolve; });
  let removeAbortListener = () => {};

  const handle = Object.freeze({
    runId,
    containerRole,
    containerId,
    ...(containerRole === "fixture" ? { fixtureId: containerId } : { proxyId: containerId }),
    health,
    closed: closedStatus,
    closeAfterCleanup: async () => {
      if (!child || (closed && expectedClose)) return { closed: true };
      let cleanupResult;
      if (!cleanupPromise) {
        cleanupPromise = Promise.resolve().then(() => cleanupOwnedResources({
          runId,
          containerRole,
          containerId,
          ...(containerRole === "fixture" ? { fixtureId: containerId } : { proxyId: containerId }),
          operationTimeoutMs: CLEANUP_OPERATION_TIMEOUT_MS,
          reasonCode: attachCode("session_complete"),
        }));
      }
      const currentCleanup = cleanupPromise;
      try {
        cleanupResult = await currentCleanup;
      } catch {
        cleanupResult = undefined;
      }
      if (!validCompleteCleanup(cleanupResult)) {
        if (cleanupPromise === currentCleanup) cleanupPromise = undefined;
        return { closed: false, code: attachCode("cleanup_failed"), sentinelPreserved: cleanupResult?.sentinelPreserved !== false };
      }
      let closedSuccessfully = closed;
      if (!closed) {
        closedSuccessfully = await terminateAfterCleanup(cleanupResult);
      }
      if (failedCode) {
        settleHealth({ status: "failed", code: failedCode, cleanupComplete: true, sentinelPreserved: false, childClosed: closedSuccessfully });
      } else if (closedSuccessfully) settleHealth({ status: "closed" });
      else settleHealth({ status: "failed", code: attachCode("process_failed"), cleanupComplete: true, sentinelPreserved: false, childClosed: false });
      return closedSuccessfully ? { closed: true } : { closed: false, code: attachCode("process_failed") };
    },
  });

  function clearStartupControls() {
    if (startupTimer !== undefined) clearTimer(startupTimer);
    startupTimer = undefined;
  }

  function settleHealth(result) {
    if (healthSettled) return;
    healthSettled = true;
    removeAbortListener();
    resolveHealth(Object.freeze(result));
  }

  async function terminateAfterCleanup(result) {
    if (!child || !validCompleteCleanup(result)) return false;
    if (!childTerminationPromise) {
      expectedClose = true;
      const currentTermination = terminateLocalChildAfterStop(child, () => closed, setTimer, clearTimer);
      const terminationPromise = currentTermination.then((result) => {
        if (!result && childTerminationPromise === terminationPromise) childTerminationPromise = undefined;
        return result;
      });
      childTerminationPromise = terminationPromise;
    }
    return childTerminationPromise;
  }

  async function failLifecycle(code) {
    if (failedCode) return cleanupPromise;
    failedCode = isAttachFailureCode(containerRole, code) ? code : attachCode("process_failed");
    clearStartupControls();
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
      if (!startAttempted) {
        const result = { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false };
        settleHealth({ status: "failed", code: failedCode, cleanupComplete: false, sentinelPreserved: true });
        if (!ready) resolveStartup({ status: "failed", code: failedCode, cleanupRequired: false });
        return result;
      }
      let cleanupResult;
      try {
        cleanupResult = await cleanupOwnedResources({ runId, containerRole, containerId,
          ...(containerRole === "fixture" ? { fixtureId: containerId } : { proxyId: containerId }),
          operationTimeoutMs: CLEANUP_OPERATION_TIMEOUT_MS, reasonCode: failedCode });
      } catch {
        cleanupResult = undefined;
      }
      const cleanupComplete = validCompleteCleanup(cleanupResult);
      let childClosed = !child || closed;
      if (cleanupComplete && !closed) childClosed = await terminateAfterCleanup(cleanupResult);
      settleHealth({
        status: "failed",
        code: cleanupComplete ? failedCode : attachCode("cleanup_failed"),
        cleanupComplete,
        sentinelPreserved: cleanupResult?.sentinelPreserved !== false,
        childClosed,
      });
      if (!ready) resolveStartup({
        status: "failed",
        code: cleanupComplete ? failedCode : attachCode("cleanup_failed"),
        cleanupRequired: true,
        cleanupComplete,
        sentinelPreserved: cleanupResult?.sentinelPreserved !== false,
        childClosed,
        ...(!childClosed && child ? { handle } : {}),
      });
      if (!cleanupComplete && cleanupPromise) cleanupPromise = undefined;
      return cleanupComplete ? cleanupResult : { cleanupComplete: false, sentinelPreserved: true, inventoryEmpty: false };
    })();
    return cleanupPromise;
  }

  function armTimeout() {
    const remaining = deadline - monotonicNow();
    if (remaining <= 0) {
      void failLifecycle(attachCode("timeout"));
      return;
    }
    startupTimer = setTimer(() => {
      if (monotonicNow() < deadline) armTimeout();
      else void failLifecycle(attachCode("timeout"));
    }, remaining);
  }

  function onAbort() {
    void failLifecycle(attachCode("aborted"));
  }

  function attachTerminalListeners(candidate) {
    if (terminalListenersAttached || !isRecord(candidate) || typeof candidate.on !== "function" || typeof candidate.once !== "function") return;
    terminalListenersAttached = true;
    candidate.on("error", () => { void failLifecycle(attachCode("process_failed")); });
    candidate.on("close", () => {
      closed = true;
      resolveClosed(true);
      if (expectedClose) {
        if (!failedCode) settleHealth({ status: "closed" });
      } else if (!ready) {
        try {
          parser.finish();
          void failLifecycle(attachCode("process_failed"));
        } catch {
          void failLifecycle(attachCode("marker_invalid"));
        }
      } else {
        void failLifecycle(attachCode("process_failed"));
      }
    });
  }

  if (signal) {
    signal.addEventListener("abort", onAbort, { once: true });
    removeAbortListener = () => signal.removeEventListener("abort", onAbort);
    if (signal.aborted) onAbort();
  }
  if (failedCode) return startup;
  armTimeout();

  const inspectPromise = Promise.resolve().then(() => inspectBeforeStart({ runId, containerRole, containerId,
    ...(containerRole === "fixture" ? { fixtureId: containerId } : { proxyId: containerId }),
    timeoutMs: remainingTimeout(deadline, monotonicNow) }));
  inspectPromise.catch(() => {});
  const inspectionOutcome = await Promise.race([
    inspectPromise.then((receipt) => ({ kind: "receipt", receipt }), () => ({ kind: "invalid" })),
    startup.then((result) => ({ kind: "startup", result })),
  ]);
  if (inspectionOutcome.kind !== "receipt") return inspectionOutcome.result;
  let preflightValid = false;
  try { preflightValid = validateBeforeStart(inspectionOutcome.receipt, runId, containerId) === true; } catch { /* Treat verifier failures as invalid inspection. */ }
  if (failedCode || !preflightValid) {
    await failLifecycle(failedCode ?? attachCode("inspection_invalid"));
    return startup;
  }

  try {
    const remaining = remainingTimeout(deadline, monotonicNow);
    if (remaining <= 0) {
      await failLifecycle(attachCode("timeout"));
      return startup;
    }
    parser = createLabExecutorV2ReadinessMarkerParser({ role: containerRole, runId });
    startAttempted = true;
    child = dockerClient.spawnAttached(containerId);
    attachTerminalListeners(child);
    if (!isAttachChild(child)) {
      await failLifecycle(attachCode("process_failed"));
      return startup;
    }
    child.stdin.on("error", () => { void failLifecycle(attachCode("process_failed")); });
    child.stdout.on("data", (chunk) => {
      if (!ready && monotonicNow() >= deadline) {
        void failLifecycle(attachCode("timeout"));
        return;
      }
      if (failedCode || !isByteChunk(chunk)) {
        if (!failedCode) void failLifecycle(attachCode("marker_invalid"));
        return;
      }
      try {
        const state = parser.push(chunk);
        if (state === "ready" && !ready) {
          if (closed || failedCode) return;
          ready = true;
          clearStartupControls();
          resolveStartup({ status: "ready", handle });
        }
      } catch {
        void failLifecycle(attachCode("marker_invalid"));
      }
    });
    child.stderr.on("data", (chunk) => {
      if (stderrEnded) {
        void failLifecycle(attachCode("process_failed"));
        return;
      }
      if (isByteChunk(chunk) && chunk.byteLength === 0) return;
      void failLifecycle(attachCode("process_failed"));
    });
    child.stdout.on("error", () => { void failLifecycle(attachCode("process_failed")); });
    child.stderr.on("error", () => { void failLifecycle(attachCode("process_failed")); });
    child.stderr.on("end", () => { stderrEnded = true; });
    child.stdout.on("end", () => {
      if (expectedClose || failedCode) return;
      if (!ready) {
        try {
          parser.finish();
          void failLifecycle(attachCode("process_failed"));
        } catch {
          void failLifecycle(attachCode("marker_invalid"));
        }
      } else {
        void failLifecycle(attachCode("process_failed"));
      }
    });
  } catch (error) {
    // The local Docker client preserves a spawned but malformed ChildProcess so
    // ownership cleanup can stop the container before attempting local kill.
    child ??= error?.unusableChild;
    attachTerminalListeners(child);
    await failLifecycle(attachCode("process_failed"));
  }

  const result = await startup;
  if (result.status === "ready" && (failedCode || closed)) {
    return { ...(await health), cleanupRequired: true, handle };
  }
  if (result.status === "ready") return result;
  return result;
}

function validateInput(input) {
  const { dockerClient, runId, containerRole, containerId, inspectBeforeStart, validateBeforeStart, cleanupOwnedResources,
    signal, timeoutMs, monotonicNow, setTimer, clearTimer } = input;
  const invalid = () => fail(attachFailureCode(containerRole === "proxy" ? "proxy" : "fixture", "input_invalid"));
  if (!dockerClient || typeof dockerClient.spawnAttached !== "function" || typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) ||
      !["fixture", "proxy"].includes(containerRole) || typeof containerId !== "string" || !DOCKER_ID_PATTERN.test(containerId) ||
      typeof inspectBeforeStart !== "function" || typeof validateBeforeStart !== "function" ||
      typeof cleanupOwnedResources !== "function" || (signal !== undefined && !isAbortSignal(signal)) ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS || typeof monotonicNow !== "function" ||
      typeof setTimer !== "function" || typeof clearTimer !== "function") invalid();
}

function isSupportCreatedReceipt(receipt, runId, fixtureId) {
  if (!isRecord(receipt) || receipt.valid !== true || receipt.phase !== "support-created" || receipt.runId !== runId ||
      !Array.isArray(receipt.containers) || receipt.containers.length !== 2) return false;
  const fixture = receipt.containers.find((container) => container?.role === "fixture");
  const proxy = receipt.containers.find((container) => container?.role === "proxy");
  return isRecord(fixture) && fixture.id === fixtureId && fixture.state === "created" &&
    isRecord(proxy) && proxy.state === "created";
}

function attachFailureCode(role, stage) {
  if (!FAILURE_STAGES.has(stage)) return `${role}_attach_process_failed`;
  return `${role}_attach_${stage}`;
}

function isAttachFailureCode(role, value) {
  return [...FAILURE_STAGES].some((stage) => value === attachFailureCode(role, stage));
}

function isAttachChild(child) {
  return isRecord(child) && isWritableStream(child.stdin) && isReadableStream(child.stdout) && isReadableStream(child.stderr) &&
    typeof child.on === "function" && typeof child.once === "function" && typeof child.kill === "function";
}

function isReadableStream(stream) {
  return stream !== null && typeof stream === "object" && typeof stream.on === "function" && typeof stream.once === "function";
}

function isWritableStream(stream) {
  return isReadableStream(stream) && typeof stream.end === "function";
}

function isByteChunk(value) {
  return value instanceof Uint8Array;
}

function isAbortSignal(signal) {
  return signal !== null && typeof signal === "object" && typeof signal.aborted === "boolean" &&
    typeof signal.addEventListener === "function" && typeof signal.removeEventListener === "function";
}

function validCompleteCleanup(result) {
  return isRecord(result) && result.cleanupComplete === true && result.inventoryEmpty === true && result.sentinelPreserved === false;
}

function remainingTimeout(deadline, monotonicNow) {
  return Math.max(0, Math.min(MAX_TIMEOUT_MS, Math.floor(deadline - monotonicNow())));
}

function terminateLocalChildAfterStop(child, isClosed, setTimer, clearTimer) {
  if (isClosed()) return Promise.resolve(true);
  if (typeof child?.kill !== "function") return Promise.resolve(false);
  if (typeof child?.once !== "function") {
    try { child.kill("SIGTERM"); }
    catch { return Promise.resolve(false); }
    return Promise.resolve(false);
  }
  return new Promise((resolve) => {
    let settled = false;
    let forceTimer;
    let closeTimer;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimer(forceTimer);
      clearTimer(closeTimer);
      resolve(value);
    };
    child.once("close", () => finish(true));
    forceTimer = setTimer(() => {
      if (isClosed()) return finish(true);
      try { child.kill("SIGKILL"); }
      catch { return finish(false); }
    }, LOCAL_CHILD_TERM_GRACE_MS);
    closeTimer = setTimer(() => finish(isClosed()), LOCAL_CHILD_CLOSE_GRACE_MS);
    try { child.kill("SIGTERM"); }
    catch { finish(false); }
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function fail(code) {
  throw new Error(code);
}
