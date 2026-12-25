/**
 * Campo opcional `scoreV4` del informe publicado V2 (DIC40D; spec `agentic-guidelines/desarrollo-seguro/public-audit-v4-partial-score.md`).
 *
 * Bloque hermano de `scoreV3`, no lo sustituye: `rubric`, `score` y `scoreV3` quedan intactos. Lo calcula el productor
 * desde las mismas dimensiones que `scoreV3` con `assessPublicAuditScoreV4`. `rubricVersion` vive solo dentro del bloque.
 * Sin el bloque el informe no cambia (la ausencia no añade clave alguna).
 *
 * Validación: vocabularios cerrados, invariantes entre campos y coherencia con el cálculo. Si el bloque trae dimensiones,
 * la nota y la cobertura deben reproducirse desde ellas (sin topes, que dependen de hallazgos publicados). Sin
 * `sealAllowed` (el sello no se publica en el MVP). Ningún campo admite texto libre.
 */
import { DIMENSION_KEYS_V4, PUBLIC_AUDIT_RUBRIC_V4, SCORE_CAP_VALUES_V4, assessPublicAuditScoreV4, type DimensionKeyV4, type DimensionStateV4 } from "./public-audit-rubric-v4-score.js";

export const PUBLIC_AUDIT_SCORE_V4_UNAVAILABLE_REASONS_V2 = [
  "essential_observation_failed",
  "coverage_below_minimum",
] as const;
export type PublicAuditScoreV4UnavailableReasonV2 = (typeof PUBLIC_AUDIT_SCORE_V4_UNAVAILABLE_REASONS_V2)[number];

/**
 * Equivalencia documental de los pesos fijos con la metodología anterior (dictamen 41 §5). Es un literal fijo: no describe
 * el cálculo, que sigue en `rubricVersion` = `public-audit-rubric-v4`.
 */
export const PUBLIC_AUDIT_SCORE_V4_METHODOLOGY_EQUIVALENCE = "Metodología V3" as const;

export type PublicAuditPublishedScoreV4V2 = {
  readonly rubricVersion: typeof PUBLIC_AUDIT_RUBRIC_V4;
  readonly score: number | null;
  readonly unavailableReason: PublicAuditScoreV4UnavailableReasonV2 | null;
  readonly appliedCap: number | null;
  /** Porcentaje 0-100 del peso de las dimensiones evaluadas (P1, P2). */
  readonly coverage: number;
  readonly provisional: boolean;
  /** N y M de «Cobertura: N de M comprobaciones resueltas.» */
  readonly resolvedChecks: number;
  readonly totalChecks: number;
  /** `findingId` publicado y acreditado del hallazgo que origina el tope; null sii `appliedCap` es null. */
  readonly appliedCapFindingRef: string | null;
  readonly dimensions: Readonly<Record<DimensionKeyV4, DimensionStateV4>>;
  /** Equivalencia «Metodología V3» (dictamen 41 §5). Ausente en bloques escritos antes de este campo. */
  readonly methodologyEquivalence?: typeof PUBLIC_AUDIT_SCORE_V4_METHODOLOGY_EQUIVALENCE;
};

const SCORE_V4_KEYS = [
  "rubricVersion", "score", "unavailableReason", "appliedCap", "coverage", "provisional",
  "resolvedChecks", "totalChecks", "appliedCapFindingRef", "dimensions",
] as const;
/** Claves que el lector acepta sin exigir: los bloques de la pasada anterior no las llevan. */
const SCORE_V4_OPTIONAL_KEYS = ["methodologyEquivalence"] as const;
const UNAVAILABLE_REASONS: readonly string[] = PUBLIC_AUDIT_SCORE_V4_UNAVAILABLE_REASONS_V2;
const ALLOWED_CAPS: readonly number[] = [...new Set(Object.values(SCORE_CAP_VALUES_V4))];
const FINDING_REF = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

/**
 * Valida el campo opcional. Ausente: no devuelve clave alguna. Presente: exactamente las claves de `SCORE_V4_KEYS`.
 * La referencia del tope debe ser un hallazgo publicado con estado `accredited`. Si no, lanza error.
 */
export function parseOptionalPublishedScoreV4V2(
  input: Record<string, unknown>,
  findings: readonly { readonly findingId: string; readonly status: string }[],
): { scoreV4?: PublicAuditPublishedScoreV4V2 } {
  if (!Object.hasOwn(input, "scoreV4")) return {};
  const value = input.scoreV4;
  if (!isPlainRecord(value) || !hasExactKeys(value, SCORE_V4_KEYS, SCORE_V4_OPTIONAL_KEYS) || !isValidScoreV4(value)) {
    throw new Error("invalid_public_audit_published_score_v4_v2");
  }
  if (value.appliedCapFindingRef !== null && !findings.some((finding) =>
      finding.findingId === value.appliedCapFindingRef && finding.status === "accredited")) {
    throw new Error("invalid_public_audit_published_score_v4_v2");
  }
  return { scoreV4: value as unknown as PublicAuditPublishedScoreV4V2 };
}

function isValidScoreV4(value: Record<string, unknown>): boolean {
  const { rubricVersion, score, unavailableReason, appliedCap, coverage, provisional } = value;
  const { resolvedChecks, totalChecks, appliedCapFindingRef, dimensions } = value;
  if (rubricVersion !== PUBLIC_AUDIT_RUBRIC_V4) return false;
  if (Object.hasOwn(value, "methodologyEquivalence") && value.methodologyEquivalence !== PUBLIC_AUDIT_SCORE_V4_METHODOLOGY_EQUIVALENCE) return false;
  if (!(score === null || isScore(score))) return false;
  if (!(unavailableReason === null || (typeof unavailableReason === "string" && UNAVAILABLE_REASONS.includes(unavailableReason)))) return false;
  if (!(appliedCap === null || (typeof appliedCap === "number" && ALLOWED_CAPS.includes(appliedCap)))) return false;
  if (typeof coverage !== "number" || !Number.isFinite(coverage) || coverage < 0 || coverage > 100) return false;
  if (typeof provisional !== "boolean") return false;

  // Invariantes: nota sii no hay motivo; la nota no supera el tope; provisional solo con nota.
  if ((score === null) !== (unavailableReason !== null)) return false;
  if (score !== null && score > (appliedCap ?? 100)) return false;
  if (provisional && score === null) return false;

  if (!isSafeNonNegativeInteger(resolvedChecks) || !isSafeNonNegativeInteger(totalChecks)) return false;
  // M = 0 (sin dimensiones aplicables) solo es válido sin nota: con M = 0, N ≤ M fuerza N = 0 y la cobertura 0 se
  // comprueba en areConsistentWithDimensions.
  if (resolvedChecks > totalChecks) return false;
  if (totalChecks === 0 && score !== null) return false;

  if (appliedCap === null) {
    if (appliedCapFindingRef !== null) return false;
  } else if (typeof appliedCapFindingRef !== "string" || !FINDING_REF.test(appliedCapFindingRef)) {
    return false;
  }
  return areConsistentWithDimensions(dimensions, score as number | null, unavailableReason, appliedCap as number | null, coverage);
}

/**
 * Coherencia con el cálculo: la cobertura debe reproducirse siempre; la nota, cuando existe, debe ser la del cálculo
 * sin topes, limitada por el tope publicado. Los topes dependen de hallazgos que el bloque no contiene.
 */
function areConsistentWithDimensions(
  dimensions: unknown,
  score: number | null,
  unavailableReason: unknown,
  appliedCap: number | null,
  coverage: unknown,
): boolean {
  if (!isPlainRecord(dimensions) || !hasExactKeys(dimensions, DIMENSION_KEYS_V4)) return false;
  for (const key of DIMENSION_KEYS_V4) {
    if (!isValidDimensionState(dimensions[key])) return false;
  }
  const states = dimensions as Record<DimensionKeyV4, DimensionStateV4>;
  let computed;
  try {
    computed = assessPublicAuditScoreV4({ essentialObservation: "complete", dimensions: states, stages: [], activeFindings: [] });
  } catch {
    return false;
  }
  if (computed.coverage !== coverage) return false;
  // Sin nota: la observación fallida no se puede reproducir desde dimensiones; la falta de cobertura sí.
  if (score === null) {
    return unavailableReason === "essential_observation_failed" || computed.unavailableReason === "coverage_below_minimum";
  }
  if (computed.score === null) return false;
  return score === Math.min(computed.score, appliedCap ?? 100);
}

function isValidDimensionState(state: unknown): state is DimensionStateV4 {
  if (!isPlainRecord(state)) return false;
  if (state.status === "scored") return hasExactKeys(state, ["status", "score"]) && isScore(state.score);
  return (state.status === "not_applicable" || state.status === "not_evaluated") && hasExactKeys(state, ["status"]);
}

function isScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[], optional: readonly string[] = []): boolean {
  const actual = Reflect.ownKeys(input);
  return keys.every((key) => Object.hasOwn(input, key)) &&
    actual.every((key) => typeof key === "string" && (keys.includes(key) || optional.includes(key)));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}
