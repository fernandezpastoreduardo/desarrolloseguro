/**
 * Campo opcional `securityDimension` del informe publicado V2
 * (agentic-guidelines/desarrollo-seguro/public-audit-v2-security-dimension-view.md).
 *
 * Aditivo: los informes sin el campo siguen siendo válidos. Solo transporta la nota propia de la dimensión y sus
 * recuentos; no lleva controles, evidencia ni texto y no interviene en la nota global ni en la rúbrica.
 */
import {
  PROVISIONAL_MIN_COVERAGE_V1,
  PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1,
} from "./public-audit-security-dimension-v1.js";

export type PublicAuditPublishedSecurityDimensionV1 = {
  policyVersion: typeof PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1;
  evaluation: "scored" | "not_evaluated" | "not_applicable";
  /** `null` si no se puede publicar cifra: cobertura menor del 50 % o dimensión sin nota. */
  score: number | null;
  measured: number;
  applicable: number;
};

const KEYS = ["policyVersion", "evaluation", "score", "measured", "applicable"] as const;
const CONTROL_COUNT = 6;
const INVALID = "public_audit_published_security_dimension_invalid";

export function parsePublicAuditPublishedSecurityDimensionV1(input: unknown): PublicAuditPublishedSecurityDimensionV1 {
  if (input === null || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== KEYS.length ||
      !KEYS.every((key) => Object.hasOwn(input, key))) invalid();
  const { policyVersion, evaluation, score, measured, applicable } = input as Record<string, unknown>;
  if (policyVersion !== PUBLIC_AUDIT_SECURITY_DIMENSION_VERSION_V1 || !isCount(applicable, CONTROL_COUNT) ||
      !isCount(measured, applicable)) invalid();
  const expected = applicable === 0 ? "not_applicable" : measured === 0 ? "not_evaluated" : "scored";
  if (evaluation !== expected) invalid();
  const publishable = expected === "scored" && measured / applicable >= PROVISIONAL_MIN_COVERAGE_V1;
  if (publishable ? !isCount(score, 100) : score !== null) invalid();
  return { policyVersion, evaluation: expected, score: score as number | null, measured, applicable };
}

function isCount(value: unknown, maximum: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= maximum;
}

function invalid(): never {
  throw new Error(INVALID);
}
