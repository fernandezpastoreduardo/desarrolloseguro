import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import {
  PROGRESS_CODE_TO_STATUS,
  PROGRESS_STATE_LABELS,
  PROGRESS_STEP_COPY,
  PROGRESS_STEP_STATUS_LABELS,
} from "./progress-copy.js";
import { explainFailure, type FailureExplanation } from "./failure-explanation.js";

export type ProgressStepStatus = keyof typeof PROGRESS_STEP_STATUS_LABELS;

export type ProgressStep = {
  stage: (typeof PUBLIC_AUDIT_V2_STAGES)[number];
  name: string;
  description: string;
  working: string;
  status: ProgressStepStatus;
  statusLabel: string;
};

/**
 * Qué se mueve en la pantalla de espera (P-4). Un único dato explícito para la lista y el panel:
 * `stage`: hay una fase en curso (brillo e icono); `transition`: el análisis sigue pero ninguna fase está en curso
 * (solo la barra del panel; con la última fase terminada, o sin avance publicado); `none`: en cola o terminado, nada se anima.
 */
export type ProgressMotion =
  | { kind: "stage"; stage: ProgressStep["stage"] }
  | { kind: "transition" }
  | { kind: "none" };

export type ProgressView = {
  hostname: string;
  state: PublicAuditV2Job["state"];
  stateLabel: string;
  steps: ProgressStep[];
  motion: ProgressMotion;
  openReport: { reportId: string } | null;
  failure: FailureExplanation | null;
  startedAt: string | null;
  finishedAt: string | null;
  elapsedMs: number | null;
};

function stepStatus(index: number, currentIndex: number, job: PublicAuditV2Job): ProgressStepStatus {
  if (job.state === "queued") return "pending";
  // El trabajo terminado no publica etapa actual: el análisis llegó al final.
  if (job.state === "complete" || job.state === "incomplete") return "passed";
  // Un trabajo fallido tampoco publica en qué etapa falló; no se inventa.
  if (job.state === "failed" && currentIndex < 0) return "unknown";
  if (currentIndex < 0) return "pending";
  if (index < currentIndex) return "passed";
  if (index > currentIndex) return isNextAfterCompleted(index, currentIndex, job) ? "started" : "pending";
  return job.progress === null ? "pending" : PROGRESS_CODE_TO_STATUS[job.progress.code];
}

/**
 * Entre dos fases el servidor no publica nada hasta el started de la siguiente (P-4): con la última fase publicada
 * `completed`, el trabajo en marcha y una fase siguiente, esa se muestra «En curso». El avance real prevalece y,
 * al ser derivado de la etapa publicada (ya monótona), nunca retrocede.
 */
function isNextAfterCompleted(index: number, currentIndex: number, job: PublicAuditV2Job): boolean {
  return job.state === "running" && index === currentIndex + 1 && job.progress?.code === "completed";
}

function elapsedSince(startedAt: string | null, until: Date): number | null {
  if (startedAt === null) return null;
  const started = Date.parse(startedAt);
  return Number.isNaN(started) ? null : Math.max(0, until.getTime() - started);
}

function progressMotion(state: PublicAuditV2Job["state"], steps: readonly ProgressStep[]): ProgressMotion {
  if (state !== "running") return { kind: "none" };
  const current = findCurrentStep(steps);
  return current === null ? { kind: "transition" } : { kind: "stage", stage: current.stage };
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
    state: job.state,
    stateLabel: PROGRESS_STATE_LABELS[job.state],
    steps,
    motion: progressMotion(job.state, steps),
    openReport: finished && job.reportId !== null ? { reportId: job.reportId } : null,
    failure: job.state === "failed" ? explainFailure(job.failureCategory) : null,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    // Terminado: el tiempo se congela en finishedAt; en curso, corre hasta ahora.
    elapsedMs: elapsedSince(job.startedAt, job.finishedAt === null ? now : new Date(job.finishedAt)),
  };
}

const CURRENT_STATUSES: readonly ProgressStepStatus[] = ["started", "partial", "unavailable", "failed"];

/** Paso que se está haciendo (o en el que se detuvo el análisis); null si aún no hay ninguno. */
export function findCurrentStep(steps: readonly ProgressStep[]): ProgressStep | null {
  return steps.find((step) => CURRENT_STATUSES.includes(step.status)) ?? null;
}

/** Última fase terminada cuando el trabajo sigue en marcha pero ninguna fase está en curso; null si no aplica. */
export function findLastCompletedStep(view: ProgressView): ProgressStep | null {
  if (view.state !== "running" || findCurrentStep(view.steps) !== null) return null;
  return [...view.steps].reverse().find((step) => step.status === "completed") ?? null;
}
