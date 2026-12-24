import type { PublicAuditV2Job } from "../public-audit-v2-admission-api.js";

type ApiStage = NonNullable<PublicAuditV2Job["progress"]>["stage"];

/**
 * Pasos visibles: grupos contiguos de las fases reales de la API, en su orden de ejecución. No hay paso de análisis:
 * `luna_analysis` nunca llega a estar en curso (`public-audit-v2-progress-steps.md`).
 */
export const PROGRESS_STEP_STAGES = {
  connection: ["target_resolution", "navigation", "deterministic_checks"],
  capture: ["capture"],
  consent: ["consent"],
  report: ["luna_analysis", "assembly"],
} as const satisfies Record<string, readonly ApiStage[]>;

export type ProgressStepId = keyof typeof PROGRESS_STEP_STAGES;

export const PROGRESS_STEP_IDS = Object.keys(PROGRESS_STEP_STAGES) as ProgressStepId[];

export type ProgressStepPosition = {
  /** Índice del paso que contiene la fase publicada. */
  index: number;
  /** La fase publicada es la última de su paso: su resultado es el del paso. */
  closesStep: boolean;
};

export function locateApiStage(stage: ApiStage): ProgressStepPosition {
  const index = PROGRESS_STEP_IDS.findIndex((id) => (PROGRESS_STEP_STAGES[id] as readonly ApiStage[]).includes(stage));
  const stages: readonly ApiStage[] = PROGRESS_STEP_STAGES[PROGRESS_STEP_IDS[index]!];
  return { index, closesStep: stages.at(-1) === stage };
}
