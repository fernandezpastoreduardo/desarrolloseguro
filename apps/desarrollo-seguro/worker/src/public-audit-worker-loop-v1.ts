import {
  normalizeHostname,
  parsePublicAuditPublishedReportV1,
  parsePublicAuditRunV1,
} from "@desarrolloseguro/core";
import type {
  PublicAuditProcessorClaimV1,
  PublicAuditProcessorDependenciesV1,
  PublicAuditProcessorResultV1,
  PublicAuditProcessorStageV1,
} from "./public-audit-processor-v1.js";

const DEFAULT_LEASE_DURATION_MS = 600_000;
const DEFAULT_IDLE_DELAY_MS = 1_000;
const DEFAULT_ERROR_DELAY_MS = 5_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
type PublicAuditFailureCodeV1 = "capture_failed" | "consent_incomplete" | "deterministic_check_failed"
  | "luna_unavailable" | "report_validation_failed" | "persistence_failed" | "lease_expired";
type PublicAuditJobProgressV1 = {
  stage: "target_resolution" | "navigation" | "capture" | "consent" | "deterministic_checks"
    | "luna_analysis" | "assembly";
  code: "started" | "completed" | "partial" | "unavailable" | "failed";
};
type ClaimedPublicAuditJobV1 = {
  jobId: string;
  hostname: string;
  profileVersion: "public-audit-v1";
  targetUrl: string;
  leaseToken: string;
};
type PublicJobQueuePort = {
  claimNext(leaseDurationMs: number): Promise<ClaimedPublicAuditJobV1 | null>;
  renewLease(jobId: string, leaseToken: string, leaseDurationMs: number): Promise<boolean>;
  updateProgress(jobId: string, leaseToken: string, progress: PublicAuditJobProgressV1): Promise<boolean>;
  fail(jobId: string, leaseToken: string, errorCode: PublicAuditFailureCodeV1): Promise<boolean>;
};
type PublicReportPublisherPort = {
  publishUnderLease(jobId: string, leaseToken: string, report: unknown): Promise<string>;
};
export type PublicAuditWorkerLoopDiagnosticV1 = {
  stage: "claim" | "progress" | "processor" | "publish" | "fail";
  code: "public_store_unavailable" | "public_progress_rejected" | "public_processor_failed"
    | "public_processor_result_invalid" | "public_publish_failed" | "public_fail_rejected"
    | "public_job_failed" | "public_job_lease_lost";
};

export type PublicAuditWorkerLoopDependenciesV1 = {
  jobStore: PublicJobQueuePort;
  reportStore: PublicReportPublisherPort;
  createProcessor(onProgress: PublicAuditProcessorDependenciesV1["onProgress"]): {
    execute(claim: PublicAuditProcessorClaimV1, signal: AbortSignal): Promise<PublicAuditProcessorResultV1>;
  };
  leaseDurationMs?: number;
  idleDelayMs?: number;
  errorDelayMs?: number;
  clock?: { now(): number };
  sleep?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  onDiagnostic?: (event: PublicAuditWorkerLoopDiagnosticV1) => void;
};

/** Polls only the dedicated public queue and publishes only through C4. */
export function createPublicAuditWorkerLoopV1(dependencies: PublicAuditWorkerLoopDependenciesV1): {
  run(signal: AbortSignal): Promise<void>;
} {
  const leaseDurationMs = dependencies.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS;
  const idleDelayMs = dependencies.idleDelayMs ?? DEFAULT_IDLE_DELAY_MS;
  const errorDelayMs = dependencies.errorDelayMs ?? DEFAULT_ERROR_DELAY_MS;
  const now = dependencies.clock?.now ?? Date.now;
  const sleep = dependencies.sleep ?? sleepUntilAborted;
  validateOptions(dependencies, leaseDurationMs, idleDelayMs, errorDelayMs);

  return {
    async run(signal) {
      while (!signal.aborted) {
        let claim: ClaimedPublicAuditJobV1 | null;
        try {
          claim = parseClaim(await dependencies.jobStore.claimNext(leaseDurationMs));
        } catch {
          diagnose(dependencies, { stage: "claim", code: "public_store_unavailable" });
          await waitForDelay(sleep, now, errorDelayMs, signal);
          continue;
        }
        if (signal.aborted) return;
        if (!claim) {
          await waitForDelay(sleep, now, idleDelayMs, signal);
          continue;
        }
        await executeClaim(claim, signal, dependencies);
      }
    },
  };
}

async function executeClaim(
  claim: ClaimedPublicAuditJobV1,
  shutdownSignal: AbortSignal,
  dependencies: PublicAuditWorkerLoopDependenciesV1,
): Promise<void> {
  const controller = new AbortController();
  const abortOnShutdown = () => controller.abort();
  shutdownSignal.addEventListener("abort", abortOnShutdown, { once: true });
  if (shutdownSignal.aborted) controller.abort();

  let progressFailure: "lease_lost" | "store_unavailable" | undefined;
  let progressWrites = Promise.resolve();
  const onProgress: PublicAuditProcessorDependenciesV1["onProgress"] = (input) => {
    let progress: PublicAuditJobProgressV1;
    try {
      progress = parseProgress(input);
    } catch {
      progressFailure = "store_unavailable";
      controller.abort();
      return;
    }
    progressWrites = progressWrites.then(async () => {
      if (progressFailure || controller.signal.aborted) return;
      let updated: boolean;
      try {
        updated = await dependencies.jobStore.updateProgress(claim.jobId, claim.leaseToken, progress);
      } catch {
        progressFailure = "store_unavailable";
        controller.abort();
        diagnose(dependencies, { stage: "progress", code: "public_store_unavailable" });
        return;
      }
      if (!updated) {
        progressFailure = "lease_lost";
        controller.abort();
        diagnose(dependencies, { stage: "progress", code: "public_progress_rejected" });
      }
    }).catch(() => {
      progressFailure = "store_unavailable";
      controller.abort();
      diagnose(dependencies, { stage: "progress", code: "public_store_unavailable" });
    });
  };

  try {
    let processor: ReturnType<PublicAuditWorkerLoopDependenciesV1["createProcessor"]>;
    try {
      processor = dependencies.createProcessor(onProgress);
    } catch {
      diagnose(dependencies, { stage: "processor", code: "public_processor_failed" });
      return;
    }
    let result: PublicAuditProcessorResultV1;
    try {
      result = await processor.execute({
        analysisId: claim.jobId,
        hostname: claim.hostname,
        targetUrl: claim.targetUrl,
        profileVersion: claim.profileVersion,
        leaseToken: claim.leaseToken,
      }, controller.signal);
    } catch {
      diagnose(dependencies, { stage: "processor", code: "public_processor_failed" });
      return;
    }
    await progressWrites;
    if (progressFailure || shutdownSignal.aborted || controller.signal.aborted) return;

    const parsed = parseProcessorResult(result, claim);
    if (!parsed) {
      diagnose(dependencies, { stage: "processor", code: "public_processor_result_invalid" });
      return;
    }
    switch (parsed.outcome) {
      case "ready_for_persistence":
      case "incomplete":
        await publishResult(claim, parsed, dependencies);
        return;
      case "failed":
        await failResult(claim, parsed, leaseDuration(dependencies), dependencies);
        return;
      case "lease_lost":
        diagnose(dependencies, { stage: "processor", code: "public_job_lease_lost" });
        return;
      case "cancelled":
        return;
    }
  } finally {
    shutdownSignal.removeEventListener("abort", abortOnShutdown);
  }
}

async function publishResult(
  claim: ClaimedPublicAuditJobV1,
  result: Extract<PublicAuditProcessorResultV1, { outcome: "ready_for_persistence" | "incomplete" }>,
  dependencies: PublicAuditWorkerLoopDependenciesV1,
): Promise<void> {
  try {
    const reportId = await dependencies.reportStore.publishUnderLease(claim.jobId, claim.leaseToken, result.report);
    if (reportId !== result.report.reportId) {
      diagnose(dependencies, { stage: "publish", code: "public_publish_failed" });
    }
  } catch {
    // C4 publication is atomic; never try a separate finish after a failed publish.
    diagnose(dependencies, { stage: "publish", code: "public_publish_failed" });
  }
}

async function failResult(
  claim: ClaimedPublicAuditJobV1,
  result: { diagnostics: [import("./public-audit-processor-v1.js").PublicAuditProcessorDiagnosticV1] },
  leaseDurationMs: number,
  dependencies: PublicAuditWorkerLoopDependenciesV1,
): Promise<void> {
  const failureCode = failureCodeForDiagnostic(result.diagnostics[0]);
  if (!failureCode) {
    diagnose(dependencies, { stage: "fail", code: "public_job_failed" });
    return;
  }
  try {
    // Refreshing under the same token confirms the failed result is still owned by this worker.
    const leaseStillOwned = await dependencies.jobStore.renewLease(claim.jobId, claim.leaseToken, leaseDurationMs);
    if (!leaseStillOwned) {
      diagnose(dependencies, { stage: "fail", code: "public_job_lease_lost" });
      return;
    }
    const failed = await dependencies.jobStore.fail(claim.jobId, claim.leaseToken, failureCode);
    if (!failed) diagnose(dependencies, { stage: "fail", code: "public_fail_rejected" });
  } catch {
    diagnose(dependencies, { stage: "fail", code: "public_store_unavailable" });
  }
}

function parseProcessorResult(
  input: unknown,
  claim: ClaimedPublicAuditJobV1,
): PublicAuditProcessorResultV1 | null {
  if (!isRecord(input) || input.analysisId !== claim.jobId || !isUuid(input.runId) || !isUuid(input.requestId) ||
      input.runId === input.requestId) return null;
  if (input.outcome === "ready_for_persistence" || input.outcome === "incomplete") {
    if (!hasExactKeys(input, ["outcome", "analysisId", "runId", "requestId", "run", "report"]) ||
        !isRecord(input.run) || !isRecord(input.report)) return null;
    let run: ReturnType<typeof parsePublicAuditRunV1>;
    let report: ReturnType<typeof parsePublicAuditPublishedReportV1>;
    try {
      run = parsePublicAuditRunV1(input.run);
      report = parsePublicAuditPublishedReportV1(input.report);
    } catch {
      return null;
    }
    const status = input.outcome === "incomplete" ? "incomplete" : "complete";
    if (run.runId !== input.runId || report.runId !== input.runId ||
        run.hostname !== claim.hostname || report.hostname !== claim.hostname ||
        run.profileVersion !== claim.profileVersion || report.profileVersion !== claim.profileVersion ||
        run.finalHostname !== report.finalHostname ||
        !sameJson(run.redirectChain, report.redirectChain) ||
        run.status !== status || report.status !== status ||
        run.startedAt !== report.startedAt || run.completedAt !== report.completedAt) return null;
    return { ...input, run, report } as unknown as PublicAuditProcessorResultV1;
  }
  if (input.outcome === "failed" || input.outcome === "lease_lost" || input.outcome === "cancelled") {
    if (!hasExactKeys(input, ["outcome", "analysisId", "runId", "requestId", "diagnostics"]) ||
        !Array.isArray(input.diagnostics) || input.diagnostics.length !== 1 ||
        !isRecord(input.diagnostics[0]) || !isStage(input.diagnostics[0].stage) ||
        !isDiagnosticCode(input.diagnostics[0].code)) return null;
    if (input.outcome === "failed" && (input.diagnostics[0].code === "lease_lost" ||
        input.diagnostics[0].code === "processor_cancelled" || input.diagnostics[0].code === "processor_deadline_exceeded")) return null;
    return input as unknown as PublicAuditProcessorResultV1;
  }
  return null;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function parseClaim(input: ClaimedPublicAuditJobV1 | null): ClaimedPublicAuditJobV1 | null {
  if (input === null) return null;
  if (!isRecord(input) || !hasExactKeys(input, ["jobId", "hostname", "profileVersion", "targetUrl", "leaseToken"]) ||
      !isUuid(input.jobId) || input.jobId !== input.jobId.toLowerCase() ||
      typeof input.hostname !== "string" || parseCanonicalHostname(input.hostname) !== input.hostname ||
      input.profileVersion !== "public-audit-v1" || typeof input.leaseToken !== "string" || !isUuid(input.leaseToken) ||
      !validTargetUrl(input.targetUrl, input.hostname)) throw new Error("public_audit_claim_response_invalid");
  return input as ClaimedPublicAuditJobV1;
}

function parseProgress(input: Parameters<PublicAuditProcessorDependenciesV1["onProgress"]>[0]): PublicAuditJobProgressV1 {
  if (!isRecord(input) || !isStage(input.stage) || !isProgressCode(input.code)) throw new Error("public_audit_progress_invalid");
  const stage = input.stage === "persistence" ? "assembly" : input.stage;
  return { stage, code: input.code };
}

function failureCodeForDiagnostic(input: { stage: PublicAuditProcessorStageV1; code: string } | undefined): PublicAuditFailureCodeV1 | null {
  if (!input || input.code === "lease_lost" || input.code === "processor_cancelled" ||
      input.code === "processor_deadline_exceeded") return null;
  if (input.code === "luna_interpretation_failed") return "luna_unavailable";
  if (input.code === "deterministic_projection_failed") return "deterministic_check_failed";
  if (input.code === "report_validation_failed" || input.code === "run_validation_failed") return "report_validation_failed";
  if (input.stage === "persistence" || input.code === "processor_cleanup_failed") return "persistence_failed";
  if (input.stage === "consent") return "consent_incomplete";
  return "capture_failed";
}

function leaseDuration(dependencies: PublicAuditWorkerLoopDependenciesV1): number {
  return dependencies.leaseDurationMs ?? DEFAULT_LEASE_DURATION_MS;
}

function validTargetUrl(input: unknown, hostname: string): input is string {
  if (typeof input !== "string" || input.length === 0 || input.length > 2_048) return false;
  try {
    const url = new URL(input);
    return (url.protocol === "http:" || url.protocol === "https:") && url.username === "" && url.password === "" &&
      url.search === "" && url.hash === "" && url.href === input && parseCanonicalHostname(url.hostname) === hostname;
  } catch {
    return false;
  }
}

function parseCanonicalHostname(input: unknown): string | null {
  try {
    if (typeof input !== "string") return null;
    const hostname = normalizeHostname(input);
    return hostname === input ? hostname : null;
  } catch {
    return null;
  }
}

async function sleepUntilAborted(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(finish, delayMs);
    const onAbort = () => finish();
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      resolve();
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function waitForDelay(
  sleep: NonNullable<PublicAuditWorkerLoopDependenciesV1["sleep"]>,
  now: () => number,
  delayMs: number,
  signal: AbortSignal,
): Promise<void> {
  const deadline = now() + delayMs;
  while (!signal.aborted) {
    const remaining = deadline - now();
    if (remaining <= 0) return;
    try {
      await sleep(remaining, signal);
    } catch {
      if (signal.aborted) return;
      // Recalculate with the injected clock before retrying an interrupted wait.
    }
    if (signal.aborted) return;
    if (now() >= deadline) return;
  }
}

function validateOptions(
  dependencies: PublicAuditWorkerLoopDependenciesV1,
  leaseDurationMs: number,
  idleDelayMs: number,
  errorDelayMs: number,
): void {
  if (!dependencies || !dependencies.jobStore || typeof dependencies.jobStore.claimNext !== "function" ||
      typeof dependencies.jobStore.updateProgress !== "function" || typeof dependencies.jobStore.renewLease !== "function" ||
      typeof dependencies.jobStore.fail !== "function" || !dependencies.reportStore ||
      typeof dependencies.reportStore.publishUnderLease !== "function" || typeof dependencies.createProcessor !== "function" ||
      !Number.isSafeInteger(leaseDurationMs) || leaseDurationMs < 30_000 || leaseDurationMs > 600_000 ||
      !Number.isSafeInteger(idleDelayMs) || idleDelayMs < 1 || !Number.isSafeInteger(errorDelayMs) || errorDelayMs < 1 ||
      dependencies.clock !== undefined && (typeof dependencies.clock.now !== "function" || !Number.isFinite(dependencies.clock.now())) ||
      dependencies.sleep !== undefined && typeof dependencies.sleep !== "function" ||
      dependencies.onDiagnostic !== undefined && typeof dependencies.onDiagnostic !== "function") {
    throw new Error("public_audit_worker_loop_configuration_invalid");
  }
}

function diagnose(dependencies: PublicAuditWorkerLoopDependenciesV1, event: PublicAuditWorkerLoopDiagnosticV1): void {
  try { dependencies.onDiagnostic?.(event); } catch { /* diagnostics cannot change terminal behavior */ }
}

function isStage(value: unknown): value is PublicAuditProcessorStageV1 {
  return value === "target_resolution" || value === "navigation" || value === "capture" || value === "consent" ||
    value === "deterministic_checks" || value === "luna_analysis" || value === "persistence";
}

function isProgressCode(value: unknown): value is PublicAuditJobProgressV1["code"] {
  return value === "started" || value === "completed" || value === "partial" || value === "unavailable" || value === "failed";
}

function isDiagnosticCode(value: unknown): boolean {
  return typeof value === "string" && [
    "capture_protocol_failed", "target_resolution_failed", "deterministic_projection_failed", "run_validation_failed",
    "luna_interpretation_failed", "report_validation_failed", "lease_lost", "processor_cancelled",
    "processor_deadline_exceeded", "capture_cleanup_failed", "processor_cleanup_failed",
  ].includes(value);
}

function isUuid(input: unknown): input is string {
  return typeof input === "string" && UUID.test(input) && input === input.toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}
