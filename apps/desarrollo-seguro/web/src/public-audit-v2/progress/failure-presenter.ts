import { ANALYSIS_FAILURE_COPY as COPY } from "../copy/analysis-failure-copy.js";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { findFailedStage, type FailureStage } from "./failure-stage.js";
import { PROGRESS_STEP_COPY } from "./progress-copy.js";

export type FailureStepStatus = keyof typeof COPY.status;

export type FailureStep = { stage: FailureStage; name: string; status: FailureStepStatus; statusLabel: string };

/** Lo que muestra la vista de error. No incluye el código de cierre ni el identificador del trabajo. */
export type FailureView = {
  hostname: string;
  title: string;
  steps: FailureStep[];
  explanationTitle: string;
  explanation: string;
  startedAt: string | null;
  finishedAt: string | null;
};

function stepStatus(index: number, failedIndex: number): FailureStepStatus {
  if (failedIndex < 0) return "unknown";
  if (index < failedIndex) return "passed";
  return index === failedIndex ? "broken" : "unreached";
}

export function presentFailure(job: PublicAuditV2Job): FailureView {
  const failed = findFailedStage(job.progress);
  const failedIndex = failed === null ? -1 : PUBLIC_AUDIT_V2_STAGES.indexOf(failed);
  return {
    hostname: job.hostname,
    title: COPY.title(job.hostname),
    steps: PUBLIC_AUDIT_V2_STAGES.map((stage, index) => {
      const status = stepStatus(index, failedIndex);
      return { stage, name: PROGRESS_STEP_COPY[stage].name, status, statusLabel: COPY.status[status] };
    }),
    explanationTitle: failed === null ? COPY.unknownStageTitle : COPY.stoppedAt(PROGRESS_STEP_COPY[failed].name),
    explanation: COPY.explanation[failed ?? "unknown"],
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
  };
}

/** Texto de la región aria-live: qué ha pasado y en qué paso, con los mismos textos que la vista. */
export function buildFailureAnnouncement(view: FailureView): string {
  return `${view.title}. ${view.explanationTitle}.`;
}
