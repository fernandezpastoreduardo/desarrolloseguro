/**
 * Campo opcional `scoreV3` del informe publicado V2 (T1 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md, sección 6).
 *
 * Publica la salida de `assessPublicAuditScoreV3` excepto `sealAllowed`, que no se publica en el MVP
 * (sección 9, Q7). Ningún campo admite texto libre. Las invariantes entre campos son las que
 * garantiza el módulo de cálculo: nota ausente <=> motivo de no disponibilidad, provisional <=> nota
 * con cobertura parcial, y nota no superior al tope aplicado.
 */
import { SCORE_CAP_VALUES, type ScoreResult } from "./public-audit-rubric-v3-score.js";

/**
 * Motivos cerrados de «nota V3 no disponible». Los dos primeros los produce `assessPublicAuditScoreV3`. El tercero lo
 * publica el worker cuando la entrada de la V3 no se puede construir (T5b): el informe sale con la V2 y sin valor inventado.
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
> & { unavailableReason: PublicAuditScoreV3UnavailableReasonV2 | null };

const SCORE_V3_KEYS = ["score", "unavailableReason", "appliedCap", "coverage", "completeness", "provisional"] as const;
const UNAVAILABLE_REASONS: readonly string[] = PUBLIC_AUDIT_SCORE_V3_UNAVAILABLE_REASONS_V2;
const COMPLETENESS_VALUES = ["complete", "partial"] as const;
const ALLOWED_CAPS: readonly number[] = [...new Set(Object.values(SCORE_CAP_VALUES))];

/**
 * Valida el campo opcional. Ausente: no devuelve clave alguna (informes anteriores). Presente: debe tener exactamente
 * las seis claves, con valores de los vocabularios cerrados y las invariantes entre campos; si no, lanza error.
 */
export function parseOptionalPublishedScoreV3V2(
  input: Record<string, unknown>,
): { scoreV3?: PublicAuditPublishedScoreV3V2 } {
  if (!Object.hasOwn(input, "scoreV3")) return {};
  const value = input.scoreV3;
  if (!isPlainRecord(value) || !hasExactKeys(value, SCORE_V3_KEYS) || !isValidScoreV3(value)) {
    throw new Error("invalid_public_audit_published_score_v3_v2");
  }
  return {
    scoreV3: {
      score: value.score,
      unavailableReason: value.unavailableReason,
      appliedCap: value.appliedCap,
      coverage: value.coverage,
      completeness: value.completeness,
      provisional: value.provisional,
    } as PublicAuditPublishedScoreV3V2,
  };
}

function isValidScoreV3(value: Record<string, unknown>): boolean {
  const { score, unavailableReason, appliedCap, coverage, completeness, provisional } = value;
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
  return true;
}

function isNullableScore(value: unknown): value is number | null {
  return value === null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100);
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
