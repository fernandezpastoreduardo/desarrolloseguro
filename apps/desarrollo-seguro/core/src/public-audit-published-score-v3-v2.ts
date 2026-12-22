/**
 * Campo opcional `scoreV3` del informe publicado V2 (T1 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md, sección 6; T6-0a).
 *
 * Publica la salida de `assessPublicAuditScoreV3` excepto `sealAllowed`, que no se publica en el MVP (sección 9, Q7).
 * Cuando el bloque existe, son obligatorios la cobertura en cifras (`resolvedChecks` = N, `totalChecks` = M) y la
 * referencia del hallazgo que origina el tope (`appliedCapFindingRef`, null sii no hay tope). El bloque completo sigue
 * siendo opcional en el informe. Ningún campo admite texto libre.
 *
 * La validación cruzada de `appliedCapFindingRef` con `findings` la hace el parser del informe: la referencia debe ser
 * un hallazgo publicado y acreditado (dictamen 16, D3: cada tope vinculado a hallazgo acreditado).
 */
import { SCORE_CAP_VALUES, type ScoreResult } from "./public-audit-rubric-v3-score.js";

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
};

const SCORE_V3_KEYS = [
  "score", "unavailableReason", "appliedCap", "coverage", "completeness", "provisional",
  "resolvedChecks", "totalChecks", "appliedCapFindingRef",
] as const;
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
  if (!isPlainRecord(value) || !hasExactKeys(value, SCORE_V3_KEYS) || !isValidScoreV3(value)) {
    throw new Error("invalid_public_audit_published_score_v3_v2");
  }
  if (value.appliedCapFindingRef !== null && !findings.some((finding) =>
      finding.findingId === value.appliedCapFindingRef && finding.status === "accredited")) {
    throw new Error("invalid_public_audit_published_score_v3_v2");
  }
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
  return true;
}

function isNullableScore(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100);
}

function isSafeNonNegativeInteger(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function hasExactKeys(input: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Reflect.ownKeys(input);
  return actual.length === keys.length && keys.every((key) => Object.hasOwn(input, key));
}

function isPlainRecord(input: unknown): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return false;
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}
