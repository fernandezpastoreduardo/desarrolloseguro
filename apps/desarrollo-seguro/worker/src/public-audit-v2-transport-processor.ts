import { randomUUID } from "node:crypto";
import { assembleIncompleteProcessorResultV2 } from "./public-audit-v2-incomplete-result.js";
import {
  createPublicAuditV2NetworkStage,
  type PublicAuditTransportRunnerV2,
} from "./public-audit-v2-network-stage.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";
import type {
  PublicAuditProcessorClaimV2,
  PublicAuditProcessorResultV2,
} from "./public-audit-worker-loop-v2.js";

export type { PublicAuditTransportRunnerV2 } from "./public-audit-v2-network-stage.js";

export type PublicAuditV2TransportProcessorDependencies = {
  runner: PublicAuditTransportRunnerV2;
  onProgress(progress: { stage: string; code: string }): void;
  now?: () => Date;
  createId?: () => string;
  /** Nota V3 (T5b). Ausente o apagada, el informe no cambia. */
  scoreV3?: PublicAuditScoreV3PublicationOption;
};

/**
 * V2-3 processor: one isolated transport run becomes an unscored, network-only (incomplete) V2 report.
 * A run that observed nothing at all fails the job; a partial run publishes what was measured.
 */
export function createPublicAuditV2TransportProcessor(dependencies: PublicAuditV2TransportProcessorDependencies) {
  const createId = dependencies.createId ?? randomUUID;
  const network = createPublicAuditV2NetworkStage({
    runner: dependencies.runner,
    onProgress: dependencies.onProgress,
    now: dependencies.now ?? (() => new Date()),
    createId,
  });
  return {
    async execute(claim: PublicAuditProcessorClaimV2, signal: AbortSignal): Promise<PublicAuditProcessorResultV2> {
      const measurement = await network.measure(claim, signal);
      if ("outcome" in measurement) return measurement;
      try {
        const result = assembleIncompleteProcessorResultV2({
          measurement, capture: measurement.capture, targetUrl: claim.targetUrl, createId,
          ...(dependencies.scoreV3 === undefined ? {} : { scoreV3: dependencies.scoreV3 }),
        });
        dependencies.onProgress({ stage: "assembly", code: "completed" });
        return result;
      } catch {
        return { outcome: "failed", analysisId: claim.analysisId, failureCode: "report_validation_failed", stage: "assembly" };
      }
    },
  };
}
