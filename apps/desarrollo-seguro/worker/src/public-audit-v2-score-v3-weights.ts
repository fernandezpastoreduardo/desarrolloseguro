/**
 * Parámetro versionado de pesos de la nota V3 (T5a de `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`,
 * decisión Q11 y `public-audit-v2-scoring-dimensions.md`, sección «Nota final»).
 *
 * Un único objeto contiene todos los pesos. Con rendimiento medido y menor que el umbral, el peso de rendimiento pasa a 20 y
 * privacidad y cumplimiento legal bajan a 40. El umbral es el mismo 80 de la regla general (sin segundo umbral).
 */
import type { DimensionKey, DimensionState, ScoreWeightTable } from "@desarrolloseguro/core/public-audit-rubric-v3-score";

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
 * Traduce el parámetro a la tabla que espera `assessPublicAuditScoreV3`.
 *
 * El módulo central usa `base` tanto para los pesos efectivos como para la cobertura. Por eso, con rendimiento bajo, `base`
 * lleva la tabla baja completa (40/40/20) y `performanceWeight` repite el peso de rendimiento de esa tabla. Consecuencia
 * conocida: la cobertura de un caso con rendimiento bajo se calcula con 40/40/20 y no con la tabla base 45/45/10 que pide la
 * spec (decisión pendiente, ver el informe de T5a).
 */
export function resolveScoreV3WeightTable(
  parameter: PublicAuditScoreV3WeightsParameter,
  performance: DimensionState,
): ScoreWeightTable {
  const lowPerformanceWeight = parameter.lowPerformance.weights.performance;
  const lowPerformance = {
    threshold: parameter.lowPerformance.threshold,
    performanceWeight: lowPerformanceWeight,
  };
  const isLowPerformance = performance.status === "scored" && performance.score < parameter.lowPerformance.threshold;
  return {
    base: isLowPerformance ? parameter.lowPerformance.weights : parameter.normal,
    lowPerformance,
  };
}
