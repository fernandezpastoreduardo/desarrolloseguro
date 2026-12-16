import { randomUUID } from "node:crypto";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { CERTIFICATE_FAILURE_REASONS, type CertificateFailureReason } from "./transport-v1-certificate-failure-reason.js";
import { adaptPublicAuditBaselineToCaptureInputV2 } from "./public-audit-baseline-adapter-v2.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import { createPublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";
import { createTransportChecksReplaySourceV2 } from "./public-audit-transport-replay-source-v2.js";
import type {
  PublicAuditProcessorClaimV2,
  PublicAuditProcessorResultV2,
} from "./public-audit-worker-loop-v2.js";
import type { TransportV1ScanJob } from "./transport-v1-executor.js";

/** The isolated transport run, reached through the runtime coordinator; the worker itself has no egress. */
export type PublicAuditTransportRunnerV2 = {
  execute(job: TransportV1ScanJob, signal: AbortSignal): Promise<{ checks: readonly ScanCheck[] }>;
};

export type PublicAuditV2TransportProcessorDependencies = {
  runner: PublicAuditTransportRunnerV2;
  onProgress(progress: { stage: string; code: string }): void;
  now?: () => Date;
  createId?: () => string;
};

/**
 * V2-3 processor: one isolated transport run becomes an unscored, network-only (incomplete) V2 report.
 * A run that observed nothing at all fails the job; a partial run publishes what was measured.
 */
export function createPublicAuditV2TransportProcessor(dependencies: PublicAuditV2TransportProcessorDependencies) {
  const now = dependencies.now ?? (() => new Date());
  const createId = dependencies.createId ?? randomUUID;
  return {
    async execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> {
      const fail = (stage: "capture" | "assembly", failureCode: "capture_failed" | "report_validation_failed"):
        PublicAuditProcessorResultV2 => ({ outcome: "failed", analysisId: claim.analysisId, failureCode, stage });
      const startedAt = canonicalInstant(now());
      dependencies.onProgress({ stage: "navigation", code: "started" });

      let checks: readonly ScanCheck[];
      try {
        checks = (await dependencies.runner.execute({
          hostname: claim.hostname, profileVersion: "transport-v1", targetUrl: null,
        }, signal)).checks;
      } catch {
        return fail("capture", "capture_failed");
      }
      dependencies.onProgress({ stage: "deterministic_checks", code: "completed" });

      try {
        const completedAt = canonicalInstant(now());
        const baseline = await createPublicAuditDeterministicBaselineV1({ source: createTransportChecksReplaySourceV2(checks) })
          .execute(claim.hostname, signal);
        const runId = createId();
        const requestId = createId();
        const reportId = createId();
        const capture = adaptPublicAuditBaselineToCaptureInputV2(
          baseline, { analysisId: claim.analysisId, runId, requestId }, completedAt, readCertificateFailureReason(checks), readHeadStatusCode(checks));
        const { run, captureFacts, report } = assemblePublicAuditBaselineAggregateV2({
          capture, reportId, startedAt, completedAt, createId,
        });
        dependencies.onProgress({ stage: "assembly", code: "completed" });
        return {
          outcome: "incomplete", analysisId: claim.analysisId, runId, requestId, reportId,
          run: run as unknown as Record<string, unknown>,
          captureFacts: captureFacts as unknown as Record<string, unknown>,
          report: report as unknown as Record<string, unknown>,
          requestedUrl404Context: {
            requestId, targetUrl: claim.targetUrl,
            openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
          },
        };
      } catch {
        return fail("assembly", "report_validation_failed");
      }
    },
  };
}

function canonicalInstant(value: Date): string {
  return value.toISOString();
}

/** Reads the closed diagnosis of a failed strict TLS verification; anything else is ignored, never guessed. */
function readCertificateFailureReason(checks: readonly ScanCheck[]): CertificateFailureReason | undefined {
  const value = checks.find((check) => check.controlId === "DS-TLS-01")?.evidence?.certificateFailureReason;
  return CERTIFICATE_FAILURE_REASONS.find((reason) => reason === value);
}

/** Reads the status of the independent HEAD request to the homepage, the confirmation of a 5xx answer. */
function readHeadStatusCode(checks: readonly ScanCheck[]): number | undefined {
  const value = checks.find((check) => check.controlId === "DS-HTTP-01" && check.method === "HEAD")?.evidence?.statusCode;
  return typeof value === "number" ? value : undefined;
}
