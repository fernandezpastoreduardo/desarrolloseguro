import {
  evaluateVerdict,
  normalizeHostname,
  sanitizeScanObservations,
  type ScanFailureDiagnostic,
  type ScanFailureCode,
  createInitialPublicAuditProgress,
  advancePublicAuditProgress,
  parsePublicAuditProgressEvent,
  type PublicAuditProgressEvent,
} from "@desarrolloseguro/core";
import {
  ScanLeaseLostError,
  type ClaimedScanJob,
  type ScanJobStore,
} from "@desarrolloseguro/persistence";
import { performance } from "node:perf_hooks";
import { captureInternalException, type InternalExceptionDiagnostic } from "./internal-exception-diagnostic.js";
import type { ScanExecutorResult } from "./public-policy-document-boundary.js";
import {
  getFailureCode,
  getFailureDiagnostic,
  getPostExecutionFailureDiagnostic,
  getProcessingErrorCode,
  type ScanJobErrorCode,
} from "./scan-job-failure-diagnostics.js";

export type { ScanJobErrorCode } from "./scan-job-failure-diagnostics.js";

export type ScanExecutor = {
  assertReady?(): Promise<void>;
  execute(
    job: ClaimedScanJob,
    signal: AbortSignal,
    onProgress?: (event: PublicAuditProgressEvent) => Promise<void>,
  ): Promise<ScanExecutorResult>;
};

export type ScanJobOutcome =
  | "idle"
  | "completed"
  | "lease_lost"
  | "retrying"
  | "failed";

export type ScanJobTelemetryEvent = {
  type: "scan_job_outcome" | "scan_job_error" | "scan_job_failure";
  outcome?: ScanJobOutcome;
  code?: ScanJobErrorCode;
  stage?: ScanJobProcessingStage;
  failureCode?: ScanFailureCode;
  failureDiagnostic?: ScanFailureDiagnostic;
  hostname?: string;
  profileVersion?: string;
  jobId?: string;
  exception?: InternalExceptionDiagnostic;
  durationMs: number;
};

export type ScanJobProcessingStage =
  | "preflight"
  | "lease_recovery"
  | "claim"
  | "validate_job"
  | "execute"
  | "persist_failure"
  | "validate_result"
  | "persist_success";

export type ScanJobTelemetry = (event: ScanJobTelemetryEvent) => void;

const DEFAULT_LEASE_DURATION_MS = 30_000;
const HEARTBEAT_INTERVAL_MS = 10_000;
const MAX_EXECUTOR_ATTEMPTS = 3;
const DEFAULT_LEASE_RECOVERY_INTERVAL_MS = 15_000;

export class ScanJobProcessor {
  private lastLeaseRecoveryAt: number | null = null;
  private leaseRecoveryInFlight: Promise<void> | null = null;

  constructor(
    private readonly store: ScanJobStore,
    private readonly executor: ScanExecutor,
    private readonly now: () => Date = () => new Date(),
    private readonly heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
    private readonly telemetry?: ScanJobTelemetry,
    private readonly leaseRecoveryIntervalMs = DEFAULT_LEASE_RECOVERY_INTERVAL_MS,
  ) {}

  async processNext(): Promise<ScanJobOutcome> {
    const startedAt = performance.now();
    let stage: ScanJobProcessingStage = "preflight";
    try {
      const outcome = await this.processNextInternal((nextStage) => {
        stage = nextStage;
      }, startedAt);
      this.emitOutcome(outcome, startedAt);
      return outcome;
    } catch (error) {
      this.emitError(error, stage, startedAt);
      this.emitOutcome("failed", startedAt);
      throw error;
    }
  }

  private async processNextInternal(
    setStage: (stage: ScanJobProcessingStage) => void,
    startedAt: number,
  ): Promise<ScanJobOutcome> {
    setStage("preflight");
    await this.executor.assertReady?.();
    const claimedAt = this.now();
    setStage("lease_recovery");
    await this.recoverExpiredLeasesIfDue(claimedAt);
    setStage("claim");
    const claimed = await this.store.claimNextScan(
      claimedAt,
      DEFAULT_LEASE_DURATION_MS,
    );
    if (!claimed) return "idle";

    setStage("validate_job");
    if (normalizeHostname(claimed.hostname) !== claimed.hostname) {
      throw new Error("invalid_hostname");
    }

    const abortController = new AbortController();
    let leaseLost = false;
    let heartbeatInFlight: Promise<void> | null = null;
    const heartbeatTimer = setInterval(() => {
      if (heartbeatInFlight) return;
      heartbeatInFlight = this.store
        .renewScanLease(
          claimed.id,
          claimed.leaseToken,
          this.now(),
          DEFAULT_LEASE_DURATION_MS,
        )
        .then((renewed) => {
          if (renewed) return;
          leaseLost = true;
          abortController.abort();
        })
        .catch(() => {
          leaseLost = true;
          abortController.abort();
        })
        .finally(() => {
          heartbeatInFlight = null;
        });
    }, this.heartbeatIntervalMs);
    heartbeatTimer.unref?.();

    let result: ScanExecutorResult | undefined;
    let executorFailed = false;
    let executorError: unknown;
    try {
      setStage("execute");
      let progress = createInitialPublicAuditProgress();
      await this.store.updateScanProgress?.(claimed.id, claimed.leaseToken, progress);
      result = await this.executor.execute(claimed, abortController.signal, async (input) => {
        const event = parsePublicAuditProgressEvent(input);
        if (!event) throw new Error("scan_progress_event_invalid");
        const next = advancePublicAuditProgress(progress, event);
        if (!next) throw new Error("scan_progress_transition_invalid");
        if (next === progress) return;
        const updated = await this.store.updateScanProgress?.(claimed.id, claimed.leaseToken, next);
        if (!updated) throw new ScanLeaseLostError();
        progress = next;
      });
    } catch (error: unknown) {
      executorFailed = true;
      executorError = error;
    } finally {
      clearInterval(heartbeatTimer);
      await heartbeatInFlight;
    }
    if (leaseLost) return "lease_lost";
    if (executorFailed || result === undefined) {
      try {
        setStage("persist_failure");
        this.emitError(executorError, "execute", startedAt, {
          hostname: claimed.hostname,
          profileVersion: claimed.profileVersion,
          jobId: claimed.id,
        });
        const failureCode = getFailureCode(executorError);
        const failureDiagnostic = getFailureDiagnostic(executorError);
        const outcome = await this.store.failScan(
          claimed.id,
          claimed.leaseToken,
          failureCode,
          MAX_EXECUTOR_ATTEMPTS,
          failureDiagnostic,
        );
        this.emitFailure(failureCode, failureDiagnostic, outcome, startedAt);
        return outcome;
      } catch (error) {
        if (error instanceof ScanLeaseLostError) return "lease_lost";
        throw error;
      }
    }
    let resultStage: "validate_result" | "persist_success" = "validate_result";
    try {
      setStage(resultStage);
      const observations = sanitizeScanObservations(
        claimed.hostname,
        claimed.profileVersion,
        result.scope,
        result.checks,
      );
      if (evaluateVerdict(observations.checks) !== result.verdict) {
        throw new Error("scan_verdict_does_not_match_checks");
      }

      resultStage = "persist_success";
      setStage("persist_success");
      const persistedResult = { ...result };
      delete persistedResult.publicPolicyDiscoveredDocuments;
      await this.store.completeScan({
        ...persistedResult,
        ...observations,
        jobId: claimed.id,
        leaseToken: claimed.leaseToken,
        hostname: claimed.hostname,
        profileVersion: claimed.profileVersion,
      });
      return "completed";
    } catch (error) {
      if (error instanceof ScanLeaseLostError) {
        return "lease_lost";
      }
      const failureCode = getFailureCode(error);
      const failureDiagnostic = getPostExecutionFailureDiagnostic(error, resultStage);
      try {
        this.emitError(error, resultStage, startedAt, {
          hostname: claimed.hostname,
          profileVersion: claimed.profileVersion,
          jobId: claimed.id,
        });
        setStage("persist_failure");
        const outcome = await this.store.failScan(
          claimed.id,
          claimed.leaseToken,
          failureCode,
          MAX_EXECUTOR_ATTEMPTS,
          failureDiagnostic,
        );
        this.emitFailure(failureCode, failureDiagnostic, outcome, startedAt);
        return outcome;
      } catch (failureError) {
        if (failureError instanceof ScanLeaseLostError) return "lease_lost";
        throw failureError;
      }
    }
  }

  private async recoverExpiredLeasesIfDue(now: Date): Promise<void> {
    const nowMs = now.getTime();
    if (
      !Number.isSafeInteger(nowMs) ||
      !Number.isSafeInteger(this.leaseRecoveryIntervalMs) ||
      this.leaseRecoveryIntervalMs < 1
    ) {
      throw new Error("scan_lease_recovery_configuration_invalid");
    }

    if (this.leaseRecoveryInFlight) await this.leaseRecoveryInFlight;
    if (
      this.lastLeaseRecoveryAt !== null &&
      nowMs - this.lastLeaseRecoveryAt < this.leaseRecoveryIntervalMs
    ) {
      return;
    }

    const recovery = this.store
      .recoverExpiredLeases(now, MAX_EXECUTOR_ATTEMPTS)
      .then(() => {
        this.lastLeaseRecoveryAt = nowMs;
      })
      .finally(() => {
        if (this.leaseRecoveryInFlight === recovery) {
          this.leaseRecoveryInFlight = null;
        }
      });
    this.leaseRecoveryInFlight = recovery;
    await recovery;
  }

  private emitOutcome(outcome: ScanJobOutcome, startedAt: number): void {
    if (!this.telemetry) return;
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    try {
      this.telemetry({ type: "scan_job_outcome", outcome, durationMs });
    } catch {
      // Telemetry must never change scan processing or expose private errors.
    }
  }

  private emitError(
    error: unknown,
    stage: ScanJobProcessingStage,
    startedAt: number,
    context?: { hostname: string; profileVersion: string; jobId: string },
  ): void {
    if (!this.telemetry) return;
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    try {
      this.telemetry({
        type: "scan_job_error",
        code: getProcessingErrorCode(error),
        stage,
        ...(context ?? {}),
        durationMs,
        exception: captureInternalException(error),
      });
    } catch {
      // Telemetry must never change scan processing or expose private errors.
    }
  }

  private emitFailure(
    failureCode: ScanFailureCode,
    failureDiagnostic: ScanFailureDiagnostic,
    outcome: ScanJobOutcome,
    startedAt: number,
  ): void {
    if (!this.telemetry) return;
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    try {
      this.telemetry({
        type: "scan_job_failure",
        outcome,
        failureCode,
        failureDiagnostic,
        durationMs,
      });
    } catch {
      // Failure telemetry must never change job processing or expose private errors.
    }
  }
}
