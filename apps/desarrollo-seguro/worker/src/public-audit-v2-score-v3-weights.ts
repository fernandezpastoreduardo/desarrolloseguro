/**
 * Parámetro versionado de pesos de la nota V3 (T5a de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * decisión Q11 y `public-audit-v2-scoring-dimensions.md`, sección «Nota final»).
 *
 * Un único objeto contiene todos los pesos. Con rendimiento medido y menor que el umbral, el peso de rendimiento pasa a 20 y
 * privacidad y cumplimiento legal bajan a 40. El umbral es el mismo 80 de la regla general (sin segundo umbral).
 */
import type { DimensionKey, ScoreWeightTable } from "@desarrolloseguro/core/public-audit-rubric-v3-score";

export type PublicAuditScoreV3WeightsParameter = {
  readonly version: string;
  /** Pesos base: rendimiento igual o superior al umbral, o no puntuado. */
  readonly normal: Readonly<Record<DimensionKey, number>>;
  readonly lowPerformance: {
    /** Rendimiento estrictamente menor que este valor activa la tabla baja. */
    readonly threshold: number;
    readonly weights: Readonly<Record<DimensionKey, number>>;
  };
};

export const PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1: PublicAuditScoreV3WeightsParameter = {
  version: "public-audit-score-v3-weights-v1",
  normal: { privacy: 45, legal: 45, performance: 10 },
  lowPerformance: {
    threshold: 80,
    weights: { privacy: 40, legal: 40, performance: 20 },
  },
};

/**
 * Traduce el parámetro a la tabla que espera `assessPublicAuditScoreV3`. La tabla `base` es siempre la normal, porque la
 * cobertura la usa en cualquier caso. La tabla de rendimiento bajo se pasa completa y el módulo central elige cuál aplica a
 * la nota según la puntuación de rendimiento. Así la cobertura con rendimiento bajo sigue la tabla base 45/45/10 (spec,
 * «Nota final»).
 */
export function resolveScoreV3WeightTable(parameter: PublicAuditScoreV3WeightsParameter): ScoreWeightTable {
  return {
    base: parameter.normal,
    lowPerformance: {
      threshold: parameter.lowPerformance.threshold,
      weights: parameter.lowPerformance.weights,
    },
  };
}
