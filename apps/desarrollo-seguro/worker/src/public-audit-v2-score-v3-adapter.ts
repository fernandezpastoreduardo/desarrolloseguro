/**
 * Adaptador puro de los datos de una evaluación V2 a la entrada `ScoreInput` de `assessPublicAuditScoreV3` (T5a de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`).
 *
 * No calcula dimensiones, no lee informes y no cablea nada al informe (eso es T5b). Recibe estados ya decididos por el
 * llamador: etapa de consentimiento, hecho de cookies no exentas antes de elegir (regla de ausencia, fuera del MVP) y
 * hallazgos activos con su tope. Los pesos llegan como parámetro versionado.
 */
import type {
  ActiveFinding,
  DimensionKey,
  DimensionState,
  ScoreInput,
  StageState,
} from "@desarrolloseguro/core/public-audit-rubric-v3-score";
import {
  PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1,
  resolveScoreV3WeightTable,
  type PublicAuditScoreV3WeightsParameter,
} from "./public-audit-v2-score-v3-weights.js";

export const CONSENT_STAGE_REF = "consent_stage";
export const ABSENCE_NOTICE_STAGE_REF = "absence_notice_rule";

export type PublicAuditV2ScoreV3Source = {
  readonly essentialObservation: ScoreInput["essentialObservation"];
  /** Privacidad, cumplimiento legal y rendimiento ya calculados por el llamador. */
  readonly dimensions: Readonly<Record<DimensionKey, DimensionState>>;
  /** Estado de la etapa de consentimiento (`decideConsentStage`). */
  readonly consentStage: StageState;
  /**
   * Hecho para la etapa de ausencia (Q3): `true` si hay cookies no exentas instaladas antes de elegir (etapa pendiente de Luna),
   * `false` si no las hay (etapa «no aplica»), `null` si no se ha podido determinar (etapa indeterminada).
   */
  readonly nonExemptCookiesBeforeChoice: boolean | null;
  /** Hallazgos activos con su tope; `capReason: null` cuando el hallazgo no limita la nota. */
  readonly activeFindings: readonly ActiveFinding[];
};

/** Traduce el hecho de ausencia al estado de su etapa. Nunca asume «no aplica» si el hecho falta. */
export function absenceStageState(nonExemptCookiesBeforeChoice: boolean | null): StageState {
  if (nonExemptCookiesBeforeChoice === null) return "indeterminate";
  return nonExemptCookiesBeforeChoice ? "indeterminate" : "not_applicable";
}

export function buildPublicAuditV2ScoreV3Input(
  source: PublicAuditV2ScoreV3Source,
  weights: PublicAuditScoreV3WeightsParameter = PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1,
): ScoreInput {
  return {
    essentialObservation: source.essentialObservation,
    dimensions: source.dimensions,
    stages: [
      { stageRef: CONSENT_STAGE_REF, state: source.consentStage },
      { stageRef: ABSENCE_NOTICE_STAGE_REF, state: absenceStageState(source.nonExemptCookiesBeforeChoice) },
    ],
    activeFindings: source.activeFindings,
    weights: resolveScoreV3WeightTable(weights, source.dimensions.performance),
  };
}
