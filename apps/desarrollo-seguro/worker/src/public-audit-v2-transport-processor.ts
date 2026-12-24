import { randomUUID } from "node:crypto";
import type { TlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";
import { assembleIncompleteProcessorResultV2 } from "./public-audit-v2-incomplete-result.js";
import {
  createPublicAuditV2NetworkStage,
  type PublicAuditTransportRunnerV2,
} from "./public-audit-v2-network-stage.js";
import {
  createPublicAuditV2ProgressSequence,
  failOpenProgressPhase,
  PublicAuditV2ProgressSequenceError,
  type PublicAuditV2ProgressSink,
} from "./public-audit-v2-progress-sequence.js";
import type {
  PublicAuditProcessorClaimV2,
  PublicAuditProcessorResultV2,
} from "./public-audit-worker-loop-v2.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";

export type { PublicAuditTransportRunnerV2 } from "./public-audit-v2-network-stage.js";

export type PublicAuditV2TransportProcessorDependencies = {
  runner: PublicAuditTransportRunnerV2;
  onProgress: PublicAuditV2ProgressSink;
  now?: () => Date;
  createId?: () => string;
  /** Nota V3 (T5b). Apagada, el informe no cambia. */
  scoreV3?: PublicAuditScoreV3PublicationOption;
  /** Bandera de hechos de transporte (DS_PUBLIC_AUDIT_V2_TRANSPORT_FACTS_ENABLED). Apagada, la medición no cambia. */
  transportFactsEnabled?: boolean;
  /** Registro TLS-E interno de la medición de red. */
  recordTlsCertificateForensics?: TlsCertificateForensicsRecorder;
};

/**
 * V2-3 processor: one isolated transport run becomes an unscored, network-only (incomplete) V2 report.
 * A run that observed nothing at all fails the job; a partial run publishes what was measured.
 * Progress: the network phases, then the phases this processor does not run (`capture`, `consent`, `luna_analysis`)
 * as `unavailable`, then `assembly`.
 */
export function createPublicAuditV2TransportProcessor(dependencies: PublicAuditV2TransportProcessorDependencies) {
  const createId = dependencies.createId ?? randomUUID;
  const network = createPublicAuditV2NetworkStage({
    runner: dependencies.runner,
    now: dependencies.now ?? (() => new Date()),
    createId,
    ...(dependencies.transportFactsEnabled === undefined ? {} : { transportFactsEnabled: dependencies.transportFactsEnabled }),
    ...(dependencies.recordTlsCertificateForensics === undefined
      ? {} : { recordTlsCertificateForensics: dependencies.recordTlsCertificateForensics }),
  });
  return {
    async execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> {
      const progress = createPublicAuditV2ProgressSequence(dependencies.onProgress);
      const measurement = await network.measure(claim, signal, progress);
      if ("outcome" in measurement) return measurement;
      progress.emit("capture", "unavailable");
      progress.emit("consent", "unavailable");
      progress.emit("luna_analysis", "unavailable");
      progress.emit("assembly", "started");
      try {
        const result = assembleIncompleteProcessorResultV2({
          measurement, capture: measurement.capture, targetUrl: claim.targetUrl, createId,
          scoreV3: dependencies.scoreV3,
        });
        progress.emit("assembly", "completed");
        return result;
      } catch (error) {
        if (error instanceof PublicAuditV2ProgressSequenceError) throw error;
        failOpenProgressPhase(progress);
        return { outcome: "failed", analysisId: claim.analysisId, failureCode: "report_validation_failed", stage: "assembly" };
      }
    },
  };
}
