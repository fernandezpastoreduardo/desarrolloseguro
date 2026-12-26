import {
  PUBLIC_AUDIT_ACCESSIBILITY_NOT_EVALUATED_CAUSES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_IMAGE_VARIANTS_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_STATUSES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_PUBLISHED_STATES_V1,
  PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1,
  type PublicAuditAccessibilityCheckResultV1,
  type PublicAuditAccessibilityMeasurementV1,
} from "./public-audit-accessibility-measurement-v1.js";
import { PUBLIC_AUDIT_ACCESSIBILITY_COUNT_KEYS_V1 } from "./public-audit-accessibility-limits-v1.js";
import {
  isAccessibilityInteger,
  isAccessibilityOneOf,
} from "./public-audit-accessibility-primitives-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformanceCanonicalUtc,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";

const ROW_KEYS = [
  "measurementVersion",
  "referenceVersion",
  "profile",
  "status",
  "observedAt",
  "noIssuesPublished",
  "checks",
] as const;

const CHECK_KEYS = ["code", "state", "variant", "counts"] as const;
const CHECK_KEYS_WITH_CAUSE = [...CHECK_KEYS, "cause"] as const;

/** Tope de recuento por comprobación: cota de validación, no un umbral del producto. */
const MAX_COUNT = 100_000;

/**
 * Valida una fila de accesibilidad por perfil de forma estricta. Lanza un error con código cerrado si no cumple.
 * Invariantes: seis comprobaciones exactas sin repetir; recuentos solo en incidencias confirmadas; `noIssuesPublished`
 * solo si todas las comprobaciones están en `no_issue_published`; medición fallida sin estados evaluados.
 */
export function parsePublicAuditAccessibilityMeasurementV1(input: unknown): PublicAuditAccessibilityMeasurementV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, ROW_KEYS)) invalid();
  const { measurementVersion, referenceVersion, profile, status, observedAt, noIssuesPublished, checks } = input;
  if (measurementVersion !== PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1) invalid();
  if (referenceVersion !== PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1) invalid();
  if (!isAccessibilityOneOf(profile, PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1)) invalid();
  if (!isAccessibilityOneOf(status, PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_STATUSES_V1)) invalid();
  if (!isPerformanceCanonicalUtc(observedAt)) invalid();
  if (typeof noIssuesPublished !== "boolean") invalid();
  if (!Array.isArray(checks)) invalid();

  const parsedChecks = checks.map(parseCheck);
  const codes = parsedChecks.map((check) => check.code);
  if (!PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.every((code) => codes.filter((item) => item === code).length === 1) ||
      codes.length !== PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1.length) invalid();

  if (status === "not_measured_failed") {
    if (noIssuesPublished || parsedChecks.some((check) => check.state !== "not_evaluated")) invalid();
  }
  if (noIssuesPublished && parsedChecks.some((check) => check.state !== "no_issue_published")) invalid();

  return {
    measurementVersion: PUBLIC_AUDIT_ACCESSIBILITY_MEASUREMENT_VERSION_V1,
    referenceVersion: PUBLIC_AUDIT_ACCESSIBILITY_REFERENCE_VERSION_V1,
    profile,
    status,
    observedAt,
    noIssuesPublished,
    checks: parsedChecks,
  };
}

/** Valida el par de filas del informe: exactamente una fila por perfil (móvil y escritorio), sin repetidos. */
export function parsePublicAuditAccessibilityMeasurementsV1(input: unknown): PublicAuditAccessibilityMeasurementV1[] {
  if (!Array.isArray(input) || input.length !== PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1.length) invalid();
  const rows = input.map((row) => parsePublicAuditAccessibilityMeasurementV1(row));
  const profiles = rows.map((row) => row.profile);
  if (!PUBLIC_AUDIT_ACCESSIBILITY_PROFILES_V1.every((profile) => profiles.filter((item) => item === profile).length === 1)) {
    invalid();
  }
  return rows;
}

function parseCheck(input: unknown): PublicAuditAccessibilityCheckResultV1 {
  if (!isPerformancePlainRecord(input)) invalid();
  const hasCause = Object.hasOwn(input, "cause");
  if (!hasPerformanceExactKeys(input, hasCause ? CHECK_KEYS_WITH_CAUSE : CHECK_KEYS)) invalid();
  const { code, state, variant, counts } = input;
  if (hasCause && (state !== "not_evaluated" ||
      !isAccessibilityOneOf(input.cause, PUBLIC_AUDIT_ACCESSIBILITY_NOT_EVALUATED_CAUSES_V1))) invalid();
  const cause = hasCause ? { cause: input.cause as "notice_covering_page" } : {};
  if (!isAccessibilityOneOf(code, PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1)) invalid();
  if (!isAccessibilityOneOf(state, PUBLIC_AUDIT_ACCESSIBILITY_PUBLISHED_STATES_V1)) invalid();

  // La variante de imágenes es una configuración de la medición: siempre presente en esa comprobación, nunca en las demás.
  if (code === "image_text_alternative_missing") {
    if (!isAccessibilityOneOf(variant, PUBLIC_AUDIT_ACCESSIBILITY_IMAGE_VARIANTS_V1)) invalid();
  } else if (variant !== null) {
    invalid();
  }

  const countKeys = PUBLIC_AUDIT_ACCESSIBILITY_COUNT_KEYS_V1[code];
  if (state !== "confirmed_issue") {
    if (counts !== null) invalid();
    return { code, state, variant: variant as PublicAuditAccessibilityCheckResultV1["variant"], counts: null, ...cause };
  }
  if (countKeys.length === 0) {
    if (counts !== null) invalid();
    return { code, state, variant: variant as PublicAuditAccessibilityCheckResultV1["variant"], counts: null, ...cause };
  }
  if (!isPerformancePlainRecord(counts) || !hasPerformanceExactKeys(counts, countKeys)) invalid();
  const values: Record<string, number> = {};
  for (const key of countKeys) {
    const value = counts[key];
    if (!isAccessibilityInteger(value, 0, MAX_COUNT)) invalid();
    values[key] = value;
  }
  // Una incidencia confirmada tiene al menos un elemento afectado.
  if (Object.values(values).reduce((sum, value) => sum + value, 0) < 1) invalid();
  return { code, state, variant: variant as PublicAuditAccessibilityCheckResultV1["variant"], counts: values };
}

function invalid(): never {
  throw new Error("invalid_public_audit_accessibility_measurement_v1");
}
