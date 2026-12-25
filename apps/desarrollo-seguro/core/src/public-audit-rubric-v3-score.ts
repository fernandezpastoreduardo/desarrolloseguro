/**
 * Módulo puro de la puntuación V3 por dimensiones (T6a de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-scoring-dimensions.md).
 *
 * Recibe notas por dimensión, estados de etapa e hallazgos activos y devuelve
 * nota, tope aplicado, cobertura, completitud, provisionalidad y permiso de sello.
 * No conoce informes, API ni textos. Los pesos se reciben como parámetro porque
 * aún no están aprobados (pregunta abierta 2 de la spec).
 */

export const DIMENSION_KEYS = ["privacy", "legal", "performance"] as const;
export type DimensionKey = (typeof DIMENSION_KEYS)[number];

export type DimensionState =
  | { readonly status: "scored"; readonly score: number }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type StageState = "applicable" | "indeterminate" | "not_applicable";

export type StageInput = {
  readonly stageRef: string;
  readonly state: StageState;
};

/**
 * Topes de nota. Cada motivo proviene de un dictamen concreto; no se derivan de
 * la gravedad genérica de la spec, que queda sustituida por estos valores.
 * - no_notice_non_exempt_cookies: dictamen #10 §3, instalación previa de cookies
 *   no exentas sin mecanismo de consentimiento visible acreditado (39).
 * - non_exempt_installation_visible_or_indeterminate: dictamen #10 §3, con
 *   mecanismo visible o resultado visual indeterminado (50).
 * - informative_breach_accredited: dictamen #12 §2.b y §7, incumplimiento
 *   informativo acreditado (50).
 * - tls_certificate_expired: dictamen 24 §1.3 (decidido por el abogado); solo si constan las condiciones del tope.
 */
export const SCORE_CAP_VALUES = {
  no_notice_non_exempt_cookies: 39,
  non_exempt_installation_visible_or_indeterminate: 50,
  informative_breach_accredited: 50,
  tls_certificate_expired: 50,
  https_redirect_missing: 50,
} as const;
export type ScoreCapReason = keyof typeof SCORE_CAP_VALUES;

export type ActiveFinding = {
  readonly findingRef: string;
  /** null: el hallazgo activo no limita la nota (p. ej. candidato o no localizada). */
  readonly capReason: ScoreCapReason | null;
};

export type ScoreWeightTable = {
  /** Pesos base: los usa la cobertura siempre y la nota si el rendimiento no es bajo. */
  readonly base: Readonly<Record<DimensionKey, number>>;
  /** Si la puntuación de rendimiento es menor que `threshold`, la nota usa `weights` en lugar de `base`. */
  readonly lowPerformance: {
    readonly threshold: number;
    readonly weights: Readonly<Record<DimensionKey, number>>;
  };
};

export type ScoreInput = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly dimensions: Readonly<Record<DimensionKey, DimensionState>>;
  readonly stages: readonly StageInput[];
  readonly activeFindings: readonly ActiveFinding[];
  readonly weights: ScoreWeightTable;
};

export type ScoreResult = {
  /** Nota entera 0-100 o null si no hay nota disponible. */
  readonly score: number | null;
  readonly unavailableReason: "essential_observation_incomplete" | "no_evaluable_dimensions" | null;
  /** Tope más bajo entre los hallazgos activos, o null si ninguno limita la nota. */
  readonly appliedCap: number | null;
  /** Porcentaje (0-100) del peso base de las dimensiones evaluadas; «no aplica» cuenta como evaluada. */
  readonly coverage: number;
  readonly completeness: "complete" | "partial";
  /**
   * Nota puntuada con comprobaciones indeterminadas o con una dimensión «no evaluada» (dictamen 37 punto 8): se rotula
   * «provisional» y no tiene sello.
   */
  readonly provisional: boolean;
  /** true solo si la nota existe, la evaluación es completa y todas las dimensiones están evaluadas. */
  readonly sealAllowed: boolean;
};

/** Cobertura mínima (peso base evaluado, en %) para publicar una nota (dictamen 40 P3). */
export const MIN_SCORE_COVERAGE_PERCENT = 50;

const INVALID = "public_audit_score_v3_invalid_input";

/** Calcula la nota V3 a partir de dimensiones, etapas e hallazgos activos. */
export function assessPublicAuditScoreV3(input: ScoreInput): ScoreResult {
  validateInput(input);

  const appliedCap = lowestCap(input.activeFindings);
  const totalBaseWeight = sumWeights(input.weights.base);
  const scoreWeights = effectiveWeights(input.dimensions.performance, input.weights);
  let evaluatedBaseWeight = 0;
  let scoredWeight = 0;
  let weightedSum = 0;

  for (const key of DIMENSION_KEYS) {
    const dimension = input.dimensions[key];
    if (dimension.status === "not_applicable") {
      evaluatedBaseWeight += input.weights.base[key];
    } else if (dimension.status === "scored") {
      evaluatedBaseWeight += input.weights.base[key];
      const weight = scoreWeights[key];
      scoredWeight += weight;
      weightedSum += weight * dimension.score;
    }
  }

  const coverage = (evaluatedBaseWeight * 100) / totalBaseWeight;
  const unavailableReason = resolveUnavailableReason(input.essentialObservation, scoredWeight, coverage);
  const rawScore = unavailableReason === null ? Math.round(weightedSum / scoredWeight) : null;
  const score = rawScore === null ? null : Math.min(rawScore, appliedCap ?? 100);

  const allDimensionsEvaluated = evaluatedBaseWeight === totalBaseWeight;
  // Dictamen 37 §8: una parte con peso no evaluada vuelve provisional la nota y parcial la evaluación. «No aplica» cuenta
  // como evaluada y las piezas informativas de peso cero no están en la tabla de pesos.
  const partial = input.stages.some((stage) => stage.state === "indeterminate") || !allDimensionsEvaluated;
  const completeness = partial ? "partial" : "complete";

  return {
    score,
    unavailableReason,
    appliedCap,
    coverage,
    completeness,
    provisional: score !== null && partial,
    sealAllowed: score !== null && completeness === "complete" && allDimensionsEvaluated,
  };
}

function resolveUnavailableReason(
  essentialObservation: ScoreInput["essentialObservation"],
  scoredWeight: number,
  coverage: number,
): ScoreResult["unavailableReason"] {
  if (essentialObservation !== "complete") return "essential_observation_incomplete";
  // Dictamen 40 P3: por debajo del 50 % del peso base evaluado no hay nota («Sin nota»).
  if (scoredWeight === 0 || coverage < MIN_SCORE_COVERAGE_PERCENT) return "no_evaluable_dimensions";
  return null;
}

/**
 * Pesos con los que las dimensiones entran en la nota. Con rendimiento puntuado y menor que el umbral se usa la tabla baja
 * completa (privacidad y legal también bajan). La cobertura no usa esta función: usa siempre `base`.
 */
function effectiveWeights(
  performance: DimensionState,
  weights: ScoreWeightTable,
): Readonly<Record<DimensionKey, number>> {
  const low = performance.status === "scored" && performance.score < weights.lowPerformance.threshold;
  return low ? weights.lowPerformance.weights : weights.base;
}

function lowestCap(findings: readonly ActiveFinding[]): number | null {
  let lowest: number | null = null;
  for (const finding of findings) {
    if (finding.capReason === null) continue;
    const value = SCORE_CAP_VALUES[finding.capReason];
    lowest = lowest === null ? value : Math.min(lowest, value);
  }
  return lowest;
}

function sumWeights(weights: Readonly<Record<DimensionKey, number>>): number {
  return DIMENSION_KEYS.reduce((sum, key) => sum + weights[key], 0);
}

function validateInput(input: ScoreInput): void {
  for (const key of DIMENSION_KEYS) {
    const dimension = input.dimensions[key];
    if (dimension.status === "scored" &&
        (!Number.isFinite(dimension.score) || dimension.score < 0 || dimension.score > 100)) {
      throw new Error(INVALID);
    }
    if (!Number.isFinite(input.weights.base[key]) || input.weights.base[key] <= 0) {
      throw new Error(INVALID);
    }
  }
  const low = input.weights.lowPerformance;
  if (!Number.isFinite(low.threshold)) throw new Error(INVALID);
  for (const key of DIMENSION_KEYS) {
    if (!Number.isFinite(low.weights[key]) || low.weights[key] <= 0) throw new Error(INVALID);
  }
  assertUnique(input.activeFindings.map((finding) => finding.findingRef));
  assertUnique(input.stages.map((stage) => stage.stageRef));
  for (const finding of input.activeFindings) {
    if (finding.capReason !== null && !Object.hasOwn(SCORE_CAP_VALUES, finding.capReason)) {
      throw new Error(INVALID);
    }
  }
}

function assertUnique(values: readonly string[]): void {
  if (new Set(values).size !== values.length) throw new Error(INVALID);
}
