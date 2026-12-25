/**
 * Nota parcial V4 (DIC40D; spec `agentic-guidelines/desarrollo-seguro/public-audit-v4-partial-score.md`, dictamen 40 A).
 *
 * Módulo puro, nueva versión de metodología. Pesos fijos 35/35/10/20 sin tabla por rendimiento. Cobertura por pesos (P1),
 * «No aplica» fuera de numerador y denominador (P2), umbral del 50 % (P3), orden de cálculo con renormalización, redondeo
 * único y topes después (P4), observación incompleta con cifra provisional (P5). Lo llama el productor del worker solo con
 * la bandera `DS_PUBLIC_AUDIT_V4_PARTIAL_SCORE_ENABLED` encendida; la versión anterior (`public-audit-rubric-v3-score.ts`)
 * se conserva para los informes publicados.
 */

export const PUBLIC_AUDIT_RUBRIC_V4 = "public-audit-rubric-v4";

export const DIMENSION_KEYS_V4 = ["privacy", "legal", "performance", "security"] as const;
export type DimensionKeyV4 = (typeof DIMENSION_KEYS_V4)[number];

/**
 * Pesos fijos de la versión (spec §1; dictamen 41 §5: «Metodología V3»). Constante única: no hay tabla alternativa ni
 * pesos dinámicos. Un cambio de pesos se hace solo aquí y con su congelación.
 */
export const RUBRIC_V4_WEIGHTS: Readonly<Record<DimensionKeyV4, number>> = {
  privacy: 35,
  legal: 35,
  performance: 10,
  security: 20,
};

/** Umbral de cobertura del 50 % (P3): por debajo no hay nota. */
export const COVERAGE_MINIMUM_V4 = 50;

export type DimensionStateV4 =
  | { readonly status: "scored"; readonly score: number }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type StageStateV4 = "applicable" | "indeterminate" | "not_applicable";

export type StageInputV4 = { readonly stageRef: string; readonly state: StageStateV4 };

/**
 * Topes de la versión 4 (spec §4). Solo un hallazgo acreditado activa tope. El tope de redirección HTTP→HTTPS queda
 * fuera: lo retiró el dictamen 31 §3.
 */
export const SCORE_CAP_VALUES_V4 = {
  no_notice_non_exempt_cookies: 39,
  non_exempt_installation_visible_or_indeterminate: 50,
  informative_breach_accredited: 50,
  tls_certificate_expired: 50,
} as const;
export type ScoreCapReasonV4 = keyof typeof SCORE_CAP_VALUES_V4;

export type ActiveFindingV4 = {
  readonly findingRef: string;
  /** null: el hallazgo no limita la nota (candidato, no concluyente, no evaluado, consentimiento no observado). */
  readonly capReason: ScoreCapReasonV4 | null;
};

export type EssentialObservationV4 = "complete" | "incomplete" | "failed";

export type ScoreInputV4 = {
  readonly essentialObservation: EssentialObservationV4;
  readonly dimensions: Readonly<Record<DimensionKeyV4, DimensionStateV4>>;
  readonly stages: readonly StageInputV4[];
  readonly activeFindings: readonly ActiveFindingV4[];
};

export type ScoreUnavailableReasonV4 = "essential_observation_failed" | "coverage_below_minimum";

export type ScoreResultV4 = {
  /** Nota entera 0-100, o null si no hay nota. */
  readonly score: number | null;
  readonly unavailableReason: ScoreUnavailableReasonV4 | null;
  /** Tope más bajo entre los hallazgos acreditados activos, o null. */
  readonly appliedCap: number | null;
  /** Porcentaje 0-100 del peso de las dimensiones evaluadas sobre el peso de las no «no aplica» (P1, P2). */
  readonly coverage: number;
  /** Nota con cifra y con partes no resueltas, o con observación incompleta (P5). */
  readonly provisional: boolean;
};

const INVALID = "public_audit_score_v4_invalid_input";

/** Calcula la nota V4 (spec §2 y §3). */
export function assessPublicAuditScoreV4(input: ScoreInputV4): ScoreResultV4 {
  validateInput(input);

  let evaluatedWeight = 0;
  let applicableWeight = 0;
  let weightedSum = 0;
  let someNotEvaluated = false;

  for (const key of DIMENSION_KEYS_V4) {
    const dimension = input.dimensions[key];
    if (dimension.status === "not_applicable") continue;
    applicableWeight += RUBRIC_V4_WEIGHTS[key];
    if (dimension.status === "not_evaluated") {
      someNotEvaluated = true;
      continue;
    }
    evaluatedWeight += RUBRIC_V4_WEIGHTS[key];
    weightedSum += RUBRIC_V4_WEIGHTS[key] * dimension.score;
  }

  const coverage = applicableWeight === 0 ? 0 : (evaluatedWeight * 100) / applicableWeight;
  const appliedCap = lowestCap(input.activeFindings);
  const partialObservation = input.essentialObservation === "incomplete";
  const indeterminateStage = input.stages.some((stage) => stage.state === "indeterminate");

  if (input.essentialObservation === "failed") {
    return result(null, "essential_observation_failed", appliedCap, coverage, false);
  }
  if (coverage < COVERAGE_MINIMUM_V4) {
    return result(null, "coverage_below_minimum", appliedCap, coverage, false);
  }

  // P4: renormaliza sobre las dimensiones evaluadas, redondea una sola vez y aplica los topes después.
  const rounded = Math.floor(weightedSum / evaluatedWeight + 0.5);
  const score = Math.min(rounded, appliedCap ?? 100);
  const provisional = someNotEvaluated || indeterminateStage || partialObservation;

  return result(score, null, appliedCap, coverage, provisional);
}

/**
 * P6: solo una nota con cifra y no provisional puede entrar en rankings, listados ordenados, filtros, comparativas, medias,
 * distintivos o sellos.
 */
export function isRankableScoreV4(result: ScoreResultV4): boolean {
  return result.score !== null && !result.provisional;
}

function result(
  score: number | null,
  unavailableReason: ScoreUnavailableReasonV4 | null,
  appliedCap: number | null,
  coverage: number,
  provisional: boolean,
): ScoreResultV4 {
  return { score, unavailableReason, appliedCap, coverage, provisional: score !== null && provisional };
}

function lowestCap(findings: readonly ActiveFindingV4[]): number | null {
  let lowest: number | null = null;
  for (const finding of findings) {
    if (finding.capReason === null) continue;
    const value = SCORE_CAP_VALUES_V4[finding.capReason];
    lowest = lowest === null ? value : Math.min(lowest, value);
  }
  return lowest;
}

function validateInput(input: ScoreInputV4): void {
  for (const key of DIMENSION_KEYS_V4) {
    const dimension = input.dimensions[key];
    if (dimension.status === "scored" &&
        (!Number.isFinite(dimension.score) || dimension.score < 0 || dimension.score > 100)) {
      throw new Error(INVALID);
    }
  }
  assertUnique(input.activeFindings.map((finding) => finding.findingRef));
  assertUnique(input.stages.map((stage) => stage.stageRef));
  for (const finding of input.activeFindings) {
    if (finding.capReason !== null && !Object.hasOwn(SCORE_CAP_VALUES_V4, finding.capReason)) {
      throw new Error(INVALID);
    }
  }
}

function assertUnique(values: readonly string[]): void {
  if (new Set(values).size !== values.length) throw new Error(INVALID);
}
