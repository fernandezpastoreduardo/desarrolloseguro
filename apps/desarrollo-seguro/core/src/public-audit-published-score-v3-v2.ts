/**
 * Campo opcional `scoreV3` del informe publicado V2 (T1 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md, sección 6; T6-0a).
 *
 * Publica la salida de `assessPublicAuditScoreV3` excepto `sealAllowed`, que no se publica en el MVP (sección 9, Q7).
 * Cuando el bloque existe, son obligatorios la cobertura en cifras (`resolvedChecks` = N, `totalChecks` = M) y la
 * referencia del hallazgo que origina el tope (`appliedCapFindingRef`, null sii no hay tope). El bloque completo sigue
 * siendo opcional en el informe. Ningún campo admite texto libre.
 *
 * Dentro del bloque, `dimensions` (F3-1) es opcional y aditivo: un `scoreV3` de nueve claves, como los ya guardados, sigue
 * siendo válido y no devuelve `dimensions`. Cuando existe, trae exactamente `privacy`, `legal` y `performance`, cada una
 * `scored` (con nota entera 0-100), `not_applicable` o `not_evaluated`, sin texto libre, cuantías ni sanciones.
 *
 * La validación cruzada de `appliedCapFindingRef` con `findings` la hace el parser del informe: la referencia debe ser
 * un hallazgo publicado y acreditado (dictamen 16, D3: cada tope vinculado a hallazgo acreditado).
 */
import { DIMENSION_KEYS, SCORE_CAP_VALUES, type DimensionKey, type DimensionState, type ScoreResult } from "./public-audit-rubric-v3-score.js";

/**
 * Versión de la metodología con la que se calculó el bloque (dictamen n.º 30): una parte obligatoria sin medir deja la
 * nota provisional. Los informes anteriores no la traen y la presentación no les atribuye esa regla.
 */
export const PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION = "public-audit-score-v3-methodology-v2" as const;

/**
 * Contrato de rankings, comparativas y medias (dictámenes n.º 25 y n.º 30): solo entra una cifra definitiva. Quedan
 * fuera la ausencia de cifra, la nota provisional y el aviso provisional por HTTP sin cifrar.
 */
export function isPublishedScoreRankingEligibleV2(input: {
  readonly score: number | null;
  readonly provisional: boolean;
  readonly provisionalHttpNote: boolean;
}): boolean {
  return input.score !== null && !input.provisional && !input.provisionalHttpNote;
}

/**
 * Motivos cerrados de «nota V3 no disponible». Los dos primeros los produce `assessPublicAuditScoreV3`. El tercero lo
 * publica el worker cuando la entrada de la V3 no se puede construir (T5b): sin valor inventado.
 */
export const PUBLIC_AUDIT_SCORE_V3_UNAVAILABLE_REASONS_V2 = [
  "essential_observation_incomplete",
  "no_evaluable_dimensions",
  "v3_input_unavailable",
] as const;
export type PublicAuditScoreV3UnavailableReasonV2 = (typeof PUBLIC_AUDIT_SCORE_V3_UNAVAILABLE_REASONS_V2)[number];

export type PublicAuditPublishedScoreV3V2 = Pick<
  ScoreResult,
  "score" | "appliedCap" | "coverage" | "completeness" | "provisional"
> & {
  unavailableReason: PublicAuditScoreV3UnavailableReasonV2 | null;
  /** N: comprobaciones resueltas (concluidas o no aplicables debidamente resueltas). */
  resolvedChecks: number;
  /** M: comprobaciones del catálogo de la versión aplicada. Entero mayor o igual que 1. */
  totalChecks: number;
  /** `findingId` publicado del hallazgo que origina el tope; null sii `appliedCap` es null. */
  appliedCapFindingRef: string | null;
  /** Opcional (F3-1): estado publicado de cada dimensión. Ausente en los informes guardados antes de F3. */
  dimensions?: PublicAuditPublishedScoreV3DimensionsV2;
  /** Opcional (dictamen n.º 30): ausente en los informes anteriores a esta versión de la metodología. */
  methodologyVersion?: typeof PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION;
};

/** Estado publicado de una dimensión: mismo vocabulario cerrado que `DimensionState` del módulo de puntuación. */
export type PublicAuditPublishedScoreV3DimensionsV2 = Readonly<Record<DimensionKey, DimensionState>>;

const SCORE_V3_KEYS = [
  "score", "unavailableReason", "appliedCap", "coverage", "completeness", "provisional",
  "resolvedChecks", "totalChecks", "appliedCapFindingRef",
] as const;
const SCORE_V3_OPTIONAL_KEYS = ["dimensions", "methodologyVersion"] as const;
const UNAVAILABLE_REASONS: readonly string[] = PUBLIC_AUDIT_SCORE_V3_UNAVAILABLE_REASONS_V2;
const COMPLETENESS_VALUES = ["complete", "partial"] as const;
const ALLOWED_CAPS: readonly number[] = [...new Set(Object.values(SCORE_CAP_VALUES))];
const FINDING_REF = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

/**
 * Valida el campo opcional. Ausente: no devuelve clave alguna (informes anteriores). Presente: exactamente las claves
 * de `SCORE_V3_KEYS`, con vocabularios cerrados e invariantes entre campos. `findingIds` son los `findingId` publicados
 * del informe con su estado; la referencia del tope debe ser uno de ellos con estado `accredited`. Si no, lanza error.
 */
export function parseOptionalPublishedScoreV3V2(
  input: Record<string, unknown>,
  findings: readonly { readonly findingId: string; readonly status: string }[],
): { scoreV3?: PublicAuditPublishedScoreV3V2 } {
  if (!Object.hasOwn(input, "scoreV3")) return {};
  const value = input.scoreV3;
  if (!isPlainRecord(value) || !hasExactKeys(value, SCORE_V3_KEYS, SCORE_V3_OPTIONAL_KEYS) || !isValidScoreV3(value)) {
    throw new Error("invalid_public_audit_published_score_v3_v2");
  }
  if (value.appliedCapFindingRef !== null && !findings.some((finding) =>
      finding.findingId === value.appliedCapFindingRef && finding.status === "accredited")) {
    throw new Error("invalid_public_audit_published_score_v3_v2");
  }
  const dimensions = Object.hasOwn(value, "dimensions")
    ? { dimensions: value.dimensions as PublicAuditPublishedScoreV3DimensionsV2 }
    : {};
  const methodology = Object.hasOwn(value, "methodologyVersion")
    ? { methodologyVersion: PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION }
    : {};
  return {
    scoreV3: {
      score: value.score as number | null,
      unavailableReason: value.unavailableReason as PublicAuditPublishedScoreV3V2["unavailableReason"],
      appliedCap: value.appliedCap as number | null,
      coverage: value.coverage as number,
      completeness: value.completeness as PublicAuditPublishedScoreV3V2["completeness"],
      provisional: value.provisional as boolean,
      resolvedChecks: value.resolvedChecks as number,
      totalChecks: value.totalChecks as number,
      appliedCapFindingRef: value.appliedCapFindingRef as string | null,
      ...dimensions,
      ...methodology,
    },
  };
}

function isValidScoreV3(value: Record<string, unknown>): boolean {
  const { score, unavailableReason, appliedCap, coverage, completeness, provisional } = value;
  const { resolvedChecks, totalChecks, appliedCapFindingRef } = value;
  if (!isNullableScore(score)) return false;
  if (!(unavailableReason === null || (typeof unavailableReason === "string" &&
      UNAVAILABLE_REASONS.includes(unavailableReason)))) return false;
  if (!(appliedCap === null || (typeof appliedCap === "number" && ALLOWED_CAPS.includes(appliedCap)))) return false;
  if (typeof coverage !== "number" || !Number.isFinite(coverage) || coverage < 0 || coverage > 100) return false;
  if (typeof completeness !== "string" || !(COMPLETENESS_VALUES as readonly string[]).includes(completeness)) return false;
  if (typeof provisional !== "boolean") return false;

  // Invariantes que produce assessPublicAuditScoreV3.
  if ((score === null) !== (unavailableReason !== null)) return false;
  if (score !== null && score > (appliedCap ?? 100)) return false;
  if (provisional !== (score !== null && completeness === "partial")) return false;

  // Cifras de cobertura: enteros, M >= 1 y N <= M. Provisional implica al menos una comprobación no resuelta.
  if (!isSafeNonNegativeInteger(resolvedChecks) || !isSafeNonNegativeInteger(totalChecks)) return false;
  if (totalChecks < 1 || resolvedChecks > totalChecks) return false;
  if (provisional && resolvedChecks >= totalChecks) return false;

  // Tope vinculado: null sii no hay tope; si existe, identificador acotado.
  if (appliedCap === null) {
    if (appliedCapFindingRef !== null) return false;
  } else if (typeof appliedCapFindingRef !== "string" || !FINDING_REF.test(appliedCapFindingRef)) {
    return false;
  }
  if (Object.hasOwn(value, "dimensions") && !areValidDimensions(value)) return false;
  if (Object.hasOwn(value, "methodologyVersion") && value.methodologyVersion !== PUBLIC_AUDIT_SCORE_V3_METHODOLOGY_VERSION) return false;
  return true;
}

/**
 * Bloque `dimensions`: exactamente una entrada por dimensión, con estado cerrado, y coherente con el resto del bloque:
 * con nota hay al menos una dimensión resuelta (puntuada o no aplica); sin dimensiones evaluables ninguna está
 * puntuada; las resueltas no superan `resolvedChecks` (cada dimensión es una comprobación del catálogo).
 */
function areValidDimensions(value: Record<string, unknown>): boolean {
  const dimensions = value.dimensions;
  if (!isPlainRecord(dimensions) || !hasExactKeys(dimensions, DIMENSION_KEYS)) return false;
  let scored = 0;
  let resolved = 0;
  for (const key of DIMENSION_KEYS) {
    const state = dimensions[key];
    if (!isValidDimensionState(state)) return false;
    if (state.status === "scored") scored += 1;
    if (state.status !== "not_evaluated") resolved += 1;
  }
  if (value.score !== null && resolved === 0) return false;
  if (value.unavailableReason === "no_evaluable_dimensions" && scored > 0) return false;
  return resolved <= (value.resolvedChecks as number);
}

function isValidDimensionState(state: unknown): state is DimensionState {
  if (!isPlainRecord(state)) return false;
  if (state.status === "scored") return hasExactKeys(state, ["status", "score"]) && isScore(state.score);
  return (state.status === "not_applicable" || state.status === "not_evaluated") && hasExactKeys(state, ["status"]);
}

function isScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

function isNullableScore(value: unknown): value is number | null {
  return value === null || isScore(value);
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(
  input: Record<string, unknown>,
  keys: readonly string[],
  optionalKeys: readonly string[] = [],
): boolean {
  const actual = Reflect.ownKeys(input);
  return keys.every((key) => Object.hasOwn(input, key)) &&
    actual.every((key) => typeof key === "string" && (keys.includes(key) || optionalKeys.includes(key)));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}
