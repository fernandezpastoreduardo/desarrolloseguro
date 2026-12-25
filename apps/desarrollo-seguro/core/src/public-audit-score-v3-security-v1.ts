/**
 * Nota V3 con Seguridad (SEC4W-1, `agentic-guidelines/desarrollo-seguro/public-audit-v3-security-weights.md`).
 *
 * Módulo puro: recibe dimensiones con sus controles evaluados y devuelve la nota global. Pesos fijos 35/35/10/20; el
 * rendimiento no duplica su peso (dictamen 31, punto 2). Renormalización según la Consulta 33: peso efectivo
 * `w′ = w · m / n` y `N = Σ w′·S / Σ w′`. No conoce informes, API ni textos.
 */
import { SCORE_CAP_VALUES, type ScoreCapReason } from "./public-audit-rubric-v3-score.js";

export const PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS_VERSION = "public-audit-score-v3-security-weights-v1" as const;

/** Pesos fijos aprobados (dictamen 31, punto 2). No dependen de la puntuación de rendimiento. */
export const PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS = {
  privacy: 35,
  legal: 35,
  performance: 10,
  security: 20,
} as const;

export type SecurityScoreV3Key = keyof typeof PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS;

export type SecurityScoreV3DimensionState =
  | {
    readonly status: "scored";
    readonly score: number;
    /** Controles evaluados (m) y totales (n) de la dimensión: 1 ≤ m ≤ n. */
    readonly evaluatedControls: number;
    readonly totalControls: number;
  }
  | { readonly status: "not_applicable" }
  | { readonly status: "not_evaluated" };

export type SecurityScoreV3Input = {
  readonly essentialObservation: "complete" | "incomplete" | "failed";
  readonly dimensions: Readonly<Record<SecurityScoreV3Key, SecurityScoreV3DimensionState>>;
  /** Motivos de tope activos. Se aplica el tope más bajo, una sola vez. */
  readonly capReasons: readonly ScoreCapReason[];
};

export type SecurityScoreV3Result = {
  /** Entero 0–100 o `null` si no hay nota. */
  readonly score: number | null;
  readonly unavailableReason: "essential_observation_incomplete" | "no_evaluable_dimensions" | null;
  readonly appliedCap: number | null;
  /** true si falta una dimensión aplicable o una dimensión puntuada tiene controles sin evaluar. */
  readonly provisional: boolean;
  /** true solo si hay nota, no es provisional y todas las dimensiones aplicables están completas. */
  readonly sealAllowed: boolean;
};

const INVALID = "public_audit_score_v3_security_invalid_input";
/** Dictamen 31, punto 1: cobertura de Seguridad menor del 50 % sin cifra. */
const MINIMUM_SECURITY_COVERAGE = 0.5;
const KEYS = Object.keys(PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS) as SecurityScoreV3Key[];

export function assessPublicAuditScoreV3WithSecurity(input: SecurityScoreV3Input): SecurityScoreV3Result {
  validate(input);

  let weightedSum = 0;
  let effectiveWeight = 0;
  let missingApplicable = false;
  let partialCoverage = false;

  for (const key of KEYS) {
    const dimension = input.dimensions[key];
    if (dimension.status === "not_applicable") continue;
    if (dimension.status === "not_evaluated") {
      missingApplicable = true;
      continue;
    }
    const coverage = dimension.evaluatedControls / dimension.totalControls;
    if (key === "security" && coverage < MINIMUM_SECURITY_COVERAGE) {
      missingApplicable = true;
      continue;
    }
    if (coverage < 1) partialCoverage = true;
    const weight = PUBLIC_AUDIT_SCORE_V3_SECURITY_WEIGHTS[key] * coverage;
    weightedSum += weight * dimension.score;
    effectiveWeight += weight;
  }

  const unavailableReason = resolveUnavailableReason(input.essentialObservation, effectiveWeight);
  const appliedCap = lowestCap(input.capReasons);
  const rawScore = unavailableReason === null ? Math.round(weightedSum / effectiveWeight) : null;
  const score = rawScore === null ? null : Math.min(rawScore, appliedCap ?? 100);
  const provisional = score !== null && (missingApplicable || partialCoverage);

  return { score, unavailableReason, appliedCap, provisional, sealAllowed: score !== null && !provisional };
}

function resolveUnavailableReason(
  essentialObservation: SecurityScoreV3Input["essentialObservation"],
  effectiveWeight: number,
): SecurityScoreV3Result["unavailableReason"] {
  if (essentialObservation !== "complete") return "essential_observation_incomplete";
  if (effectiveWeight === 0) return "no_evaluable_dimensions";
  return null;
}

function lowestCap(reasons: readonly ScoreCapReason[]): number | null {
  let lowest: number | null = null;
  for (const reason of reasons) {
    const value = SCORE_CAP_VALUES[reason];
    lowest = lowest === null ? value : Math.min(lowest, value);
  }
  return lowest;
}

function validate(input: SecurityScoreV3Input): void {
  for (const key of KEYS) {
    const dimension = input.dimensions[key];
    if (dimension.status !== "scored") continue;
    if (!Number.isFinite(dimension.score) || dimension.score < 0 || dimension.score > 100) throw new Error(INVALID);
    const { evaluatedControls: m, totalControls: n } = dimension;
    if (!Number.isInteger(n) || n < 1 || !Number.isInteger(m) || m < 1 || m > n) throw new Error(INVALID);
  }
  for (const reason of input.capReasons) {
    if (!Object.hasOwn(SCORE_CAP_VALUES, reason)) throw new Error(INVALID);
  }
}
