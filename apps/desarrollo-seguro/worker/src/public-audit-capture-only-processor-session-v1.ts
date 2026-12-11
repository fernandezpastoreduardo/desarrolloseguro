import { normalizeHostname } from "@desarrolloseguro/core";
import type {
  PublicAuditProcessorCaptureSessionV1,
  PublicAuditProcessorContextV1,
  PublicAuditProcessorTargetV1,
} from "./public-audit-processor-v1.js";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
  type PublicAuditCaptureBridgeByteBudgetV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import {
  parsePublicAuditCaptureOnlyRequestV1,
  parsePublicAuditCaptureOnlyResultV1,
  type PublicAuditCaptureOnlyReadyV1,
  type PublicAuditCaptureOnlyRequestV1,
  type PublicAuditCaptureOnlyResultV1,
} from "./public-audit-capture-only-protocol-v1.js";
import { executePublicAuditCaptureOnlyWorkerClientV1 } from "./public-audit-capture-only-worker-client-v1.js";
import {
  RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS,
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
} from "./runtime-coordinator-timeouts.js";

const CLEANUP_GRACE_MS = RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS - RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type PublicAuditCaptureOnlyProcessorProgressV1 = (stage: "capture" | "consent", code:
  "started" | "completed" | "partial" | "unavailable" | "failed") => void;

export type PublicAuditCaptureOnlyBridgeAnalysisInputV1 = {
  analysisId: string;
  runId: string;
  requestId: string;
  hostname: string;
  targetUrl: string;
  signal: AbortSignal;
  timeoutMs: number;
  byteBudget: PublicAuditCaptureBridgeByteBudgetV1;
};

export type PublicAuditCaptureOnlyBridgeAnalysisResultV1 = {
  analysisId: string;
  status: "complete" | "incomplete" | "failed";
  scenarios: {
    reject: { scenario: "reject"; status: "complete" | "incomplete" | "failed"; causeCode: string | null };
    accept_withdraw: { scenario: "accept_withdraw"; status: "complete" | "incomplete" | "failed"; causeCode: string | null };
  };
  bytesUsed: number;
};

export type PublicAuditCaptureOnlyProcessorSessionDependenciesV1 = {
  socketPath: string;
  expectedSocketUid: number;
  expectedSocketGid: number;
  runBridgeAnalysis(input: PublicAuditCaptureOnlyBridgeAnalysisInputV1): Promise<PublicAuditCaptureOnlyBridgeAnalysisResultV1>;
  executeCaptureClient?: typeof executePublicAuditCaptureOnlyWorkerClientV1;
  now?: () => number;
};

export type PublicAuditCaptureOnlyProcessorSessionInputV1 = PublicAuditProcessorContextV1 & {
  target: PublicAuditProcessorTargetV1;
  signal: AbortSignal;
  onProgress: PublicAuditCaptureOnlyProcessorProgressV1;
};

/** Adapts the isolated capture socket and existing consent bridge to the public processor port. */
export async function openPublicAuditCaptureOnlyProcessorSessionV1(
  dependencies: PublicAuditCaptureOnlyProcessorSessionDependenciesV1,
  input: PublicAuditCaptureOnlyProcessorSessionInputV1,
): Promise<PublicAuditProcessorCaptureSessionV1> {
  validateDependencies(dependencies);
  const now = dependencies.now ?? Date.now;
  const request = parseRequest(input, now);
  if (input.signal.aborted) return Promise.reject(new Error("public_audit_capture_only_session_cancelled"));

  const clientAbort = new AbortController();
  const forwardAbort = (): void => clientAbort.abort();
  input.signal.addEventListener("abort", forwardAbort, { once: true });
  if (input.signal.aborted) forwardAbort();

  let resolveReady!: (ready: { analysisId: string; requestId: string }) => void;
  let rejectReady!: (error: Error) => void;
  const readyPromise = new Promise<{ analysisId: string; requestId: string }>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  // The client may fail before the processor calls waitUntilReady().
  void readyPromise.catch(() => undefined);

  let clientSettled = false;
  let clientResult: PublicAuditCaptureOnlyResultV1 | undefined;
  let clientFailure: Error | undefined;
  let closePromise: Promise<void> | undefined;
  let waitStarted = false;
  let finishStarted = false;
  let consentProgressStarted = false;
  const executeClient = dependencies.executeCaptureClient ?? executePublicAuditCaptureOnlyWorkerClientV1;
  const clientPromise = executeClient({
    socketPath: dependencies.socketPath,
    expectedSocketUid: dependencies.expectedSocketUid,
    expectedSocketGid: dependencies.expectedSocketGid,
    request,
    signal: clientAbort.signal,
    now,
    onReady: async (ready, callbackSignal) => {
      assertReadyMatchesRequest(ready, request);
      resolveReady({ analysisId: ready.analysisId, requestId: ready.requestId });
      if (callbackSignal.aborted) throw new Error("public_audit_capture_only_session_cancelled");
      if (!consentProgressStarted) {
        consentProgressStarted = true;
        input.onProgress("consent", "started");
      }
      const byteBudget = createPublicAuditCaptureBridgeByteBudgetV1();
      try {
        const analysis = await dependencies.runBridgeAnalysis({
          analysisId: request.analysisId,
          runId: request.runId,
          requestId: request.requestId,
          hostname: request.requestedHostname,
          targetUrl: request.targetUrl,
          signal: callbackSignal,
          timeoutMs: Math.min(RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS, request.deadlineAt - now()),
          byteBudget,
        });
        assertBridgeAnalysisMatchesRequest(analysis, request, byteBudget);
        input.onProgress("consent", analysis.status === "complete" ? "completed"
          : analysis.status === "incomplete" ? "partial" : "unavailable");
      } catch (error) {
        input.onProgress("consent", callbackSignal.aborted ? "unavailable" : "failed");
        throw safeBridgeError(error, callbackSignal);
      }
    },
  }).then((result) => parsePublicAuditCaptureOnlyResultV1(result, request, { now })).then((parsed) => {
    clientResult = parsed;
    clientSettled = true;
    input.signal.removeEventListener("abort", forwardAbort);
    return parsed;
  }).catch((error: unknown) => {
    clientFailure = safeClientError(error, input.signal);
    clientSettled = true;
    input.signal.removeEventListener("abort", forwardAbort);
    rejectReady(clientFailure);
    throw clientFailure;
  });
  void clientPromise.catch(() => undefined);

  const session: PublicAuditProcessorCaptureSessionV1 = {
    async waitUntilReady(signal) {
      if (waitStarted) throw new Error("public_audit_capture_only_session_ready_reused");
      waitStarted = true;
      return waitWithSignal(readyPromise, signal, "public_audit_capture_only_session_cancelled");
    },
    async finish(signal) {
      if (finishStarted) throw new Error("public_audit_capture_only_session_finish_reused");
      finishStarted = true;
      if (!waitStarted) throw new Error("public_audit_capture_only_session_not_ready");
      await waitWithSignal(readyPromise, signal, "public_audit_capture_only_session_cancelled");
      if (clientFailure) throw clientFailure;
      const result = await waitWithSignal(clientPromise, signal, "public_audit_capture_only_session_cancelled");
      return result.captureResult;
    },
    close() {
      closePromise ??= closeSession();
      return closePromise;
    },
  };

  return session;

  async function closeSession(): Promise<void> {
    if (!clientSettled) clientAbort.abort();
    const settled = clientPromise.then(() => true, () => true);
    try {
      if (!await waitForBoolean(settled, now() + CLEANUP_GRACE_MS, now)) {
        throw new Error("public_audit_capture_only_session_cleanup_timeout");
      }
    } finally {
      input.signal.removeEventListener("abort", forwardAbort);
    }
    if (clientResult && !clientFailure) return;
    // Closing a failed/cancelled session is cleanup success; the original lifecycle
    // method reports the sanitized failure and the processor will not publish it.
  }
}

function parseRequest(
  input: PublicAuditCaptureOnlyProcessorSessionInputV1,
  now: () => number,
): PublicAuditCaptureOnlyRequestV1 {
  if (!input || !(input.signal instanceof AbortSignal) || typeof input.onProgress !== "function" ||
      !isUuid(input.analysisId) || !isUuid(input.runId) || !isUuid(input.requestId) ||
      input.analysisId === input.runId || input.analysisId === input.requestId || input.runId === input.requestId ||
      typeof input.hostname !== "string" || typeof input.targetUrl !== "string" || !input.target ||
      input.target.hostname !== input.hostname) {
    throw new Error("public_audit_capture_only_session_input_invalid");
  }
  let normalizedHostname: string;
  try { normalizedHostname = normalizeHostname(input.hostname); } catch { normalizedHostname = ""; }
  if (normalizedHostname !== input.hostname) throw new Error("public_audit_capture_only_session_input_invalid");
  const currentTime = now();
  if (!Number.isSafeInteger(currentTime) || currentTime < 0) {
    throw new Error("public_audit_capture_only_session_clock_invalid");
  }
  return parsePublicAuditCaptureOnlyRequestV1({
    protocolVersion: 1,
    kind: "public_audit_capture",
    analysisId: input.analysisId,
    runId: input.runId,
    requestId: input.requestId,
    requestedHostname: input.hostname,
    targetUrl: input.targetUrl,
    deadlineAt: currentTime + RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS,
  }, { now });
}

function assertReadyMatchesRequest(
  ready: PublicAuditCaptureOnlyReadyV1,
  request: PublicAuditCaptureOnlyRequestV1,
): void {
  if (ready.analysisId !== request.analysisId || ready.runId !== request.runId ||
      ready.requestId !== request.requestId || ready.requestedHostname !== request.requestedHostname) {
    throw new Error("public_audit_capture_only_session_ready_invalid");
  }
}

function assertBridgeAnalysisMatchesRequest(
  result: PublicAuditCaptureOnlyBridgeAnalysisResultV1,
  request: PublicAuditCaptureOnlyRequestV1,
  budget: PublicAuditCaptureBridgeByteBudgetV1,
): void {
  if (!isRecord(result) || !exactKeys(result, ["analysisId", "status", "scenarios", "bytesUsed"]) ||
      result.analysisId !== request.analysisId || !isRecord(result.scenarios) ||
      !exactKeys(result.scenarios, ["reject", "accept_withdraw"]) ||
      !isBranch(result.scenarios.reject, "reject") || !isBranch(result.scenarios.accept_withdraw, "accept_withdraw") ||
      !oneOf(["complete", "incomplete", "failed"], result.status) ||
      !Number.isSafeInteger(result.bytesUsed) || result.bytesUsed !== budget.bytesUsed ||
      result.bytesUsed < 0 || result.bytesUsed > 16 * 1024 * 1024 ||
      expectedAnalysisStatus(result.scenarios.reject.status, result.scenarios.accept_withdraw.status) !== result.status) {
    throw new Error("public_audit_capture_only_session_bridge_result_invalid");
  }
}

function isBranch(value: unknown, scenario: "reject" | "accept_withdraw"): boolean {
  return isRecord(value) && exactKeys(value, ["scenario", "status", "causeCode"]) && value.scenario === scenario &&
    oneOf(["complete", "incomplete", "failed"], value.status) &&
    (value.causeCode === null || typeof value.causeCode === "string" && /^[a-z][a-z0-9]*(?:_[a-z0-9]+){0,15}$/u.test(value.causeCode)) &&
    (value.status === "complete") === (value.causeCode === null);
}

function validateDependencies(dependencies: PublicAuditCaptureOnlyProcessorSessionDependenciesV1): void {
  if (!dependencies || typeof dependencies.socketPath !== "string" || !dependencies.socketPath.startsWith("/") ||
      !Number.isSafeInteger(dependencies.expectedSocketUid) || dependencies.expectedSocketUid < 0 ||
      !Number.isSafeInteger(dependencies.expectedSocketGid) || dependencies.expectedSocketGid < 0 ||
      typeof dependencies.runBridgeAnalysis !== "function" ||
      dependencies.executeCaptureClient !== undefined && typeof dependencies.executeCaptureClient !== "function" ||
      dependencies.now !== undefined && typeof dependencies.now !== "function") {
    throw new Error("public_audit_capture_only_session_configuration_invalid");
  }
}

function safeBridgeError(error: unknown, signal: AbortSignal): Error {
  if (signal.aborted) return new Error("public_audit_capture_only_session_cancelled");
  if (error instanceof Error && error.message === "capture_timeout") return new Error("public_audit_capture_only_session_timeout");
  return new Error("public_audit_capture_only_session_bridge_failed");
}

function safeClientError(error: unknown, signal: AbortSignal): Error {
  if (signal.aborted) return new Error("public_audit_capture_only_session_cancelled");
  if ((error instanceof Error && error.message === "public_audit_capture_only_timeout") ||
      safeCauseCode(error) === "public_audit_capture_only_session_timeout") {
    return new Error("public_audit_capture_only_session_timeout");
  }
  if (error instanceof Error && error.message === "public_audit_capture_only_capture_callback_failed") {
    if (safeCauseCode(error) === "public_audit_capture_only_session_cancelled") {
      return new Error("public_audit_capture_only_session_cancelled");
    }
    if (safeCauseCode(error) === "public_audit_capture_only_session_timeout") {
      return new Error("public_audit_capture_only_session_timeout");
    }
    return new Error("public_audit_capture_only_session_bridge_failed");
  }
  return new Error("public_audit_capture_only_session_transport_failed");
}

function safeCauseCode(error: unknown): string | null {
  if (!isRecord(error) || !(error.cause instanceof Error)) return null;
  return oneOf([
    "public_audit_capture_only_session_cancelled",
    "public_audit_capture_only_session_timeout",
    "public_audit_capture_only_session_bridge_failed",
  ], error.cause.message) ? error.cause.message : null;
}

function waitWithSignal<T>(promise: Promise<T>, signal: AbortSignal, code: string): Promise<T> {
  if (!(signal instanceof AbortSignal)) return Promise.reject(new Error("public_audit_capture_only_session_signal_invalid"));
  if (signal.aborted) return Promise.reject(new Error(code));
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      cleanup();
      reject(new Error(code));
    };
    const cleanup = (): void => signal.removeEventListener("abort", onAbort);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then((value) => { cleanup(); resolve(value); }, (error: unknown) => { cleanup(); reject(error); });
    if (signal.aborted) onAbort();
  });
}

async function waitForBoolean(promise: Promise<boolean>, deadlineAt: number, now: () => number): Promise<boolean> {
  const remaining = deadlineAt - now();
  if (remaining <= 0) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), remaining); });
  try { return await Promise.race([promise, timeout]); }
  finally { if (timer) clearTimeout(timer); }
}

function expectedAnalysisStatus(
  rejectStatus: "complete" | "incomplete" | "failed",
  acceptStatus: "complete" | "incomplete" | "failed",
): "complete" | "incomplete" | "failed" {
  if (rejectStatus === "failed" || acceptStatus === "failed") return "failed";
  return rejectStatus === "complete" && acceptStatus === "complete" ? "complete" : "incomplete";
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<const T extends readonly string[]>(values: T, value: unknown): value is T[number] {
  return typeof value === "string" && values.includes(value as T[number]);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length && expected.every((key) => Object.hasOwn(value, key));
}
