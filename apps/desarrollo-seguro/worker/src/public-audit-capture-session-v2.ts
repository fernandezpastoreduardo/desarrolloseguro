import { parseScanTargetUrl } from "@desarrolloseguro/core";
import {
  aggregatePublicAuditCaptureCheckpointsV2,
  type PublicAuditCaptureCheckpointResultV2,
  type PublicAuditCaptureCheckpointAggregationDependenciesV2,
} from "./public-audit-capture-checkpoints-v2.js";
import {
  createPublicAuditCaptureFactsRowBudgetV2,
  type PublicAuditCaptureFactsRowBudgetV2,
} from "./public-audit-capture-facts-row-budget-v2.js";

export type PublicAuditCaptureBranchV2 = "reject" | "accept_withdraw";
export type PublicAuditCapturePhaseV2 = "before_consent" | "rejected" | "accepted" | "after_withdrawal";
export type PublicAuditCaptureCheckpointV2 = "initial" | "after_action" | "after_reload";

export type PublicAuditCaptureAttributionV2 = {
  branch: PublicAuditCaptureBranchV2;
  phase: PublicAuditCapturePhaseV2;
  checkpoint: PublicAuditCaptureCheckpointV2;
};

export type PublicAuditCaptureSessionIdentityV2 = {
  analysisId: string;
  runId: string;
  requestId: string;
  requestedHostname: string;
};

export type PublicAuditCaptureSessionPortV2 = {
  captureCheckpoint(
    attribution: PublicAuditCaptureAttributionV2,
    context: { signal: AbortSignal; reserve(byteLength: number): void },
  ): Promise<unknown>;
  close(signal: AbortSignal): Promise<void>;
};

export type PublicAuditCaptureSessionDependenciesV2 =
  Omit<PublicAuditCaptureCheckpointAggregationDependenciesV2, "reserve"> & {
    reserve(byteLength: number): void;
    open(input: {
      identity: PublicAuditCaptureSessionIdentityV2;
      targetUrl: string;
      branch: PublicAuditCaptureBranchV2;
      deadlineAt: number;
      signal: AbortSignal;
      rowBudget: PublicAuditCaptureFactsRowBudgetV2;
      reserve(byteLength: number): void;
      allocate<T>(factory: () => T): T;
      now(): number;
    }): Promise<PublicAuditCaptureSessionPortV2>;
    now?: () => number;
    cleanupGraceMs: number;
  };

export type PublicAuditCaptureSessionRequestV2 = PublicAuditCaptureSessionIdentityV2 & {
  targetUrl: string;
  deadlineAt: number;
  signal: AbortSignal;
  leaseSignal: AbortSignal;
};

export type PublicAuditCaptureSessionErrorCodeV2 =
  | "capture_timeout"
  | "capture_cancelled"
  | "capture_lease_lost"
  | "capture_budget_exceeded"
  | "capture_protocol_failed"
  | "capture_cleanup_failed";

export type PublicAuditCaptureSessionStageV2 = "admission" | "open" | "checkpoint" | "close" | "aggregate";

export class PublicAuditCaptureSessionErrorV2 extends Error {
  readonly code: PublicAuditCaptureSessionErrorCodeV2;
  readonly stage: PublicAuditCaptureSessionStageV2;

  constructor(code: PublicAuditCaptureSessionErrorCodeV2, stage: PublicAuditCaptureSessionStageV2) {
    super(code);
    this.name = "PublicAuditCaptureSessionErrorV2";
    this.code = code;
    this.stage = stage;
  }
}

const ATTRIBUTIONS = Object.freeze([
  Object.freeze({ branch: "reject", phase: "before_consent", checkpoint: "initial" } as const),
  Object.freeze({ branch: "reject", phase: "rejected", checkpoint: "after_action" } as const),
  Object.freeze({ branch: "accept_withdraw", phase: "before_consent", checkpoint: "initial" } as const),
  Object.freeze({ branch: "accept_withdraw", phase: "accepted", checkpoint: "after_action" } as const),
  Object.freeze({ branch: "accept_withdraw", phase: "accepted", checkpoint: "after_reload" } as const),
  Object.freeze({ branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_action" } as const),
  Object.freeze({ branch: "accept_withdraw", phase: "after_withdrawal", checkpoint: "after_reload" } as const),
]) satisfies readonly Readonly<PublicAuditCaptureAttributionV2>[];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;
const MAX_TIMER_MS = 2_147_483_647;
const ALLOWED_ERROR_CODES: readonly PublicAuditCaptureSessionErrorCodeV2[] = [
  "capture_timeout", "capture_cancelled", "capture_lease_lost", "capture_budget_exceeded",
  "capture_protocol_failed", "capture_cleanup_failed",
];

/** Orchestrates the seven public checkpoints and returns only after both branch contexts are closed. */
export async function createPublicAuditCaptureSessionV2(
  request: PublicAuditCaptureSessionRequestV2,
  dependencies: PublicAuditCaptureSessionDependenciesV2,
) {
  const now = dependencies.now ?? (() => performance.now());
  const targetUrl = validateAdmission(request, dependencies, now);
  const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(request.analysisId);
  const interruption = createInterruption(request, dependencies.cleanupGraceMs, now);
  const results: unknown[] = [];
  let active: PublicAuditCaptureSessionPortV2 | undefined;
  let pendingOpen: Promise<PublicAuditCaptureSessionPortV2> | undefined;
  let output: ReturnType<typeof aggregatePublicAuditCaptureCheckpointsV2> | undefined;
  let primaryError: PublicAuditCaptureSessionErrorV2 | undefined;
  let closeError: PublicAuditCaptureSessionErrorV2 | undefined;

  try {
    for (const branch of ["reject", "accept_withdraw"] as const) {
      interruption.throwIfInterrupted("open");
      pendingOpen = Promise.resolve().then(() => dependencies.open({
        identity: identityOf(request), targetUrl,
        branch, deadlineAt: request.deadlineAt,
        signal: interruption.signal, rowBudget, reserve: dependencies.reserve,
        allocate: dependencies.allocate, now,
      }));
      try {
        active = await interruption.wait(pendingOpen, "open");
        pendingOpen = undefined;
      } catch (error) {
        active = await recoverLateOpen(pendingOpen, dependencies.cleanupGraceMs, interruption.signal);
        pendingOpen = undefined;
        throw error;
      }

      const branchAttributions = ATTRIBUTIONS.filter(({ branch: candidate }) => candidate === branch);
      for (const attribution of branchAttributions) {
        interruption.throwIfInterrupted("checkpoint");
        const checkpoint = await interruption.wait(
          active.captureCheckpoint(attribution, { signal: interruption.signal, reserve: dependencies.reserve }),
          "checkpoint",
        );
        interruption.throwIfInterrupted("checkpoint");
        if (!matchesCheckpoint(checkpoint, request, attribution)) {
          throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "checkpoint");
        }
        results.push(checkpoint);
      }

      const branchSession = active;
      active = undefined;
      await closeSession(branchSession, dependencies.cleanupGraceMs);
    }

    interruption.throwIfInterrupted("aggregate");
    try {
      output = aggregatePublicAuditCaptureCheckpointsV2(results, dependencies);
    } catch (error) {
      throw mapFailure(error, "aggregate");
    }
    interruption.throwIfInterrupted("aggregate");
  } catch (error) {
    primaryError = mapFailure(error, getStage(error));
  }

  if (active) {
    const branchSession = active;
    try {
      await closeSession(branchSession, dependencies.cleanupGraceMs);
    } catch {
      closeError = new PublicAuditCaptureSessionErrorV2("capture_cleanup_failed", "close");
    }
  } else if (pendingOpen) {
    try {
      active = await recoverLateOpen(pendingOpen, dependencies.cleanupGraceMs, interruption.signal);
      pendingOpen = undefined;
      if (active) {
        const branchSession = active;
        await closeSession(branchSession, dependencies.cleanupGraceMs);
      }
    } catch {
      closeError = new PublicAuditCaptureSessionErrorV2("capture_cleanup_failed", "close");
    }
  }

  interruption.dispose();
  if (closeError) throw closeError;
  if (primaryError) throw primaryError;
  if (!output) throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "aggregate");
  return output;
}

function validateAdmission(
  request: PublicAuditCaptureSessionRequestV2,
  dependencies: PublicAuditCaptureSessionDependenciesV2,
  now: () => number,
): string {
  if (!isRecord(request) || !hasExactKeys(request, [
    "analysisId", "runId", "requestId", "requestedHostname", "targetUrl", "deadlineAt", "signal", "leaseSignal",
  ]) || !UUID.test(request.analysisId) || !UUID.test(request.runId) ||
      !UUID.test(request.requestId) || new Set([request.analysisId, request.runId, request.requestId]).size !== 3 ||
      typeof request.requestedHostname !== "string" || typeof request.targetUrl !== "string" ||
      !Number.isFinite(request.deadlineAt) || !isAbortSignal(request.signal) || !isAbortSignal(request.leaseSignal) ||
      !isRecord(dependencies) || typeof dependencies.open !== "function" ||
      typeof dependencies.reserve !== "function" || typeof dependencies.allocate !== "function" ||
      !Number.isSafeInteger(dependencies.cleanupGraceMs) || dependencies.cleanupGraceMs < 1 ||
      dependencies.cleanupGraceMs > MAX_TIMER_MS || typeof now !== "function") {
    throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "admission");
  }
  let parsedTarget: ReturnType<typeof parseScanTargetUrl>;
  try { parsedTarget = parseScanTargetUrl(request.targetUrl); }
  catch { throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "admission"); }
  if (parsedTarget.targetUrl !== request.targetUrl || parsedTarget.hostname !== request.requestedHostname) {
    throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "admission");
  }
  let currentTime: number;
  try { currentTime = now(); } catch { currentTime = Number.NaN; }
  if (!Number.isFinite(currentTime)) throw new PublicAuditCaptureSessionErrorV2("capture_protocol_failed", "admission");
  if (request.leaseSignal.aborted) throw new PublicAuditCaptureSessionErrorV2("capture_lease_lost", "admission");
  if (request.signal.aborted) throw new PublicAuditCaptureSessionErrorV2("capture_cancelled", "admission");
  if (request.deadlineAt <= currentTime) throw new PublicAuditCaptureSessionErrorV2("capture_timeout", "admission");
  return parsedTarget.targetUrl;
}

function createInterruption(
  request: PublicAuditCaptureSessionRequestV2,
  cleanupGraceMs: number,
  now: () => number,
) {
  const controller = new AbortController();
  let failure: PublicAuditCaptureSessionErrorV2 | undefined;
  let resolveInterrupted: ((error: PublicAuditCaptureSessionErrorV2) => void) | undefined;
  const interrupted = new Promise<PublicAuditCaptureSessionErrorV2>((resolve) => { resolveInterrupted = resolve; });
  const interrupt = (code: PublicAuditCaptureSessionErrorCodeV2): void => {
    if (failure) return;
    failure = new PublicAuditCaptureSessionErrorV2(code, "checkpoint");
    controller.abort(code);
    resolveInterrupted?.(failure);
  };
  const onCancel = (): void => interrupt("capture_cancelled");
  const onLeaseLost = (): void => interrupt("capture_lease_lost");
  request.signal.addEventListener("abort", onCancel, { once: true });
  request.leaseSignal.addEventListener("abort", onLeaseLost, { once: true });
  if (request.leaseSignal.aborted) onLeaseLost();
  else if (request.signal.aborted) onCancel();
  const remainingMs = Math.max(1, Math.min(MAX_TIMER_MS, request.deadlineAt - now()));
  const deadlineTimer = setTimeout(() => interrupt("capture_timeout"), remainingMs);

  return {
    signal: controller.signal,
    throwIfInterrupted(stage: PublicAuditCaptureSessionStageV2): void {
      if (failure) throw new PublicAuditCaptureSessionErrorV2(failure.code, stage);
      if (request.leaseSignal.aborted) throw new PublicAuditCaptureSessionErrorV2("capture_lease_lost", stage);
      if (request.signal.aborted) throw new PublicAuditCaptureSessionErrorV2("capture_cancelled", stage);
      if (request.deadlineAt <= now()) throw new PublicAuditCaptureSessionErrorV2("capture_timeout", stage);
    },
    async wait<T>(operation: Promise<T>, stage: PublicAuditCaptureSessionStageV2): Promise<T> {
      try {
        const abortResult = interrupted.then((error) => { throw error; });
        const result = await Promise.race([operation, abortResult]);
        if (failure) throw new PublicAuditCaptureSessionErrorV2(failure.code, stage);
        return result;
      } catch (error) {
        throw mapFailure(failure ?? error, stage);
      }
    },
    dispose(): void {
      clearTimeout(deadlineTimer);
      request.signal.removeEventListener("abort", onCancel);
      request.leaseSignal.removeEventListener("abort", onLeaseLost);
    },
    get failure(): PublicAuditCaptureSessionErrorV2 | undefined { return failure; },
    cleanupGraceMs,
  };
}

async function closeSession(session: PublicAuditCaptureSessionPortV2, cleanupGraceMs: number): Promise<void> {
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const cleanupFailed = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort("capture_cleanup_failed");
      reject(new PublicAuditCaptureSessionErrorV2("capture_cleanup_failed", "close"));
    }, cleanupGraceMs);
  });
  try {
    await Promise.race([Promise.resolve().then(() => session.close(controller.signal)), cleanupFailed]);
  } catch {
    throw new PublicAuditCaptureSessionErrorV2("capture_cleanup_failed", "close");
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function recoverLateOpen(
  opening: Promise<PublicAuditCaptureSessionPortV2> | undefined,
  cleanupGraceMs: number,
  signal: AbortSignal,
): Promise<PublicAuditCaptureSessionPortV2 | undefined> {
  if (!opening || !signal.aborted) return undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new PublicAuditCaptureSessionErrorV2("capture_cleanup_failed", "close")), cleanupGraceMs);
  });
  try { return await Promise.race([opening, timedOut]); }
  catch (error) {
    if (error instanceof PublicAuditCaptureSessionErrorV2 && error.code === "capture_cleanup_failed") throw error;
    return undefined;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function matchesCheckpoint(
  input: unknown,
  request: PublicAuditCaptureSessionRequestV2,
  attribution: PublicAuditCaptureAttributionV2,
): input is PublicAuditCaptureCheckpointResultV2 {
  return isRecord(input) && input.contractVersion === 2 && input.analysisId === request.analysisId &&
    input.runId === request.runId && input.requestId === request.requestId &&
    input.requestedHostname === request.requestedHostname && input.branch === attribution.branch &&
    input.phase === attribution.phase && input.checkpoint === attribution.checkpoint;
}

function identityOf(request: PublicAuditCaptureSessionRequestV2): PublicAuditCaptureSessionIdentityV2 {
  return {
    analysisId: request.analysisId,
    runId: request.runId,
    requestId: request.requestId,
    requestedHostname: request.requestedHostname,
  };
}

function mapFailure(error: unknown, stage: PublicAuditCaptureSessionStageV2): PublicAuditCaptureSessionErrorV2 {
  if (error instanceof PublicAuditCaptureSessionErrorV2) {
    return new PublicAuditCaptureSessionErrorV2(error.code, stage);
  }
  const code = isRecord(error) && typeof error.code === "string" && ALLOWED_ERROR_CODES.includes(error.code as PublicAuditCaptureSessionErrorCodeV2)
    ? error.code as PublicAuditCaptureSessionErrorCodeV2
    : "capture_protocol_failed";
  return new PublicAuditCaptureSessionErrorV2(code, stage);
}

function getStage(error: unknown): PublicAuditCaptureSessionStageV2 {
  return error instanceof PublicAuditCaptureSessionErrorV2 ? error.stage : "checkpoint";
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return isRecord(value) && typeof value.aborted === "boolean" &&
    typeof value.addEventListener === "function" && typeof value.removeEventListener === "function";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
