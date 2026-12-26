import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import {
  PROGRESS_CODE_TO_STATUS,
  PROGRESS_STATE_LABELS,
  PROGRESS_STEP_FAILED_TEXT,
  PROGRESS_STEP_COPY,
  PROGRESS_STEP_STATUS_LABELS,
} from "./progress-copy.js";
import { explainFailure, type FailureExplanation } from "./failure-explanation.js";
import { locateApiStage, PROGRESS_STEP_IDS, type ProgressStepId, type ProgressStepPosition } from "./progress-steps.js";

export type ProgressStepStatus = keyof typeof PROGRESS_STEP_STATUS_LABELS;

export type ProgressStep = {
  stage: ProgressStepId;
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
  /** Análisis por delante en cola; null si no está en cola o la API no lo informa. */
  queueAhead: number | null;
};

function stepStatus(index: number, job: PublicAuditV2Job): ProgressStepStatus {
  if (job.state === "queued") return "pending";
  // El trabajo terminado no publica etapa actual: el análisis llegó al final.
  if (job.state === "complete" || job.state === "incomplete") return "passed";
  // Trabajo fallido con la fase que publica la API: el paso de esa fase es «No se completó» (FLW2-T4).
  if (job.state === "failed" && job.failureStage) return failedStepStatus(index, job.failureStage);
  // Sin fase de la API, el último progreso visto por la pantalla (retenido al fallar) marca el paso; si no hay, nada.
  if (job.progress === null) return job.state === "failed" ? "unknown" : "pending";
  const current = locateApiStage(job.progress.stage);
  if (index < current.index) return "passed";
  if (index > current.index) return isNextAfterCompleted(index, current, job) ? "started" : "pending";
  // Un paso de varias fases sigue en curso hasta el resultado de la última, salvo que alguna falle.
  if (!current.closesStep && job.progress.code !== "failed") return "started";
  return PROGRESS_CODE_TO_STATUS[job.progress.code];
}

/** Pasos de un trabajo fallido: anteriores «Superado», el de la fase del fallo «No se completó», posteriores «Pendiente». */
function failedStepStatus(index: number, failureStage: NonNullable<PublicAuditV2Job["failureStage"]>): ProgressStepStatus {
  const failed = locateApiStage(failureStage);
  if (index < failed.index) return "passed";
  return index === failed.index ? "failed" : "pending";
}

/**
 * Entre dos pasos el servidor no publica nada hasta el started del siguiente (P-4): con la última fase de un paso
 * `completed`, el trabajo en marcha y un paso siguiente, ese se muestra «En curso». El avance real prevalece y,
 * al ser derivado de la etapa publicada (ya monótona), nunca retrocede.
 */
function isNextAfterCompleted(index: number, current: ProgressStepPosition, job: PublicAuditV2Job): boolean {
  return job.state === "running" && index === current.index + 1 && current.closesStep && job.progress?.code === "completed";
}

function elapsedSince(startedAt: string | null, until: Date): number | null {
  if (startedAt === null) return null;
  const started = Date.parse(startedAt);
  return Number.isNaN(started) ? null : Math.max(0, until.getTime() - started);
}

function progressMotion(state: PublicAuditV2Job["state"], steps: readonly ProgressStep[]): ProgressMotion {
  if (state !== "running") return { kind: "none" };
  const current = findCurrentStep(steps);
  if (current === null) return { kind: "transition" };
  return current.status === "failed" ? { kind: "none" } : { kind: "stage", stage: current.stage };
}

export function presentProgress(job: PublicAuditV2Job, now: Date): ProgressView {
  const steps = PROGRESS_STEP_IDS.map((stage, index): ProgressStep => {
    const status = stepStatus(index, job);
    const copy = PROGRESS_STEP_COPY[stage];
    const text = status === "failed" ? { description: PROGRESS_STEP_FAILED_TEXT, working: PROGRESS_STEP_FAILED_TEXT } : {};
    return { stage, ...copy, ...text, status, statusLabel: PROGRESS_STEP_STATUS_LABELS[status] };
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
    queueAhead: job.state === "queued" ? (job.queueAhead ?? null) : null,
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
