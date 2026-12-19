import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import {
  PROGRESS_CODE_TO_STATUS,
  PROGRESS_FAILURE_REASONS,
  PROGRESS_STATE_LABELS,
  PROGRESS_STEP_COPY,
  PROGRESS_STEP_STATUS_LABELS,
} from "./progress-copy.js";

export type ProgressStepStatus = keyof typeof PROGRESS_STEP_STATUS_LABELS;

export type ProgressStep = {
  stage: (typeof PUBLIC_AUDIT_V2_STAGES)[number];
  name: string;
  description: string;
  status: ProgressStepStatus;
  statusLabel: string;
};

export type ProgressView = {
  hostname: string;
  stateLabel: string;
  steps: ProgressStep[];
  openReport: { reportId: string } | null;
  failureReason: string | null;
  startedAt: string | null;
  elapsedMs: number | null;
};

function stepStatus(index: number, currentIndex: number, job: PublicAuditV2Job): ProgressStepStatus {
  if (job.state === "queued" || currentIndex < 0) return "pending";
  if (index < currentIndex) return "passed";
  if (index > currentIndex) return "pending";
  return job.progress === null ? "pending" : PROGRESS_CODE_TO_STATUS[job.progress.code];
}

function elapsedSince(startedAt: string | null, now: Date): number | null {
  if (startedAt === null) return null;
  const started = Date.parse(startedAt);
  return Number.isNaN(started) ? null : Math.max(0, now.getTime() - started);
}

export function presentProgress(job: PublicAuditV2Job, now: Date): ProgressView {
  const currentIndex = job.progress === null ? -1 : PUBLIC_AUDIT_V2_STAGES.indexOf(job.progress.stage);
  const steps = PUBLIC_AUDIT_V2_STAGES.map((stage, index): ProgressStep => {
    const status = stepStatus(index, currentIndex, job);
    return { stage, ...PROGRESS_STEP_COPY[stage], status, statusLabel: PROGRESS_STEP_STATUS_LABELS[status] };
  });
  const finished = job.state === "complete" || job.state === "incomplete";
  return {
    hostname: job.hostname,
    stateLabel: PROGRESS_STATE_LABELS[job.state],
    steps,
    openReport: finished && job.reportId !== null ? { reportId: job.reportId } : null,
    failureReason: job.state === "failed" && job.errorCode !== null ? PROGRESS_FAILURE_REASONS[job.errorCode] : null,
    startedAt: job.startedAt,
    elapsedMs: elapsedSince(job.startedAt, now),
  };
}
