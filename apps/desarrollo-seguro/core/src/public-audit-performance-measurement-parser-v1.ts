import {
  PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1,
  PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1,
  PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1,
  PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1,
  type PublicAuditMeasuredPerformanceV1,
  type PublicAuditPerformanceMeasurementV1,
  type PublicAuditPerformanceMetricKeyV1,
} from "./public-audit-performance-measurement-v1.js";
import {
  PUBLIC_AUDIT_PERFORMANCE_METRIC_RANGES_V1,
  PUBLIC_AUDIT_PERFORMANCE_SCORE_RANGE_V1,
  PUBLIC_AUDIT_PERFORMANCE_THROTTLING_BY_PROFILE_V1,
} from "./public-audit-performance-measurement-limits-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformanceCanonicalUtc,
  isPerformanceMetricValue,
  isPerformancePlainRecord,
  isPerformanceUuid,
} from "./public-audit-performance-measurement-primitives-v1.js";

const ROW_KEYS = [
  "evidenceRef",
  "profile",
  "throttling",
  "status",
  "observedAt",
  "metrics",
  "score",
  "scoringVersion",
] as const;

export type PublicAuditPerformanceMeasurementParseOptionsV1 = {
  /** Referencias de evidencia del informe. Si se indica, cada `evidenceRef` debe estar en este conjunto. */
  evidenceRefs?: readonly string[];
};

/** Valida una fila `performance_measurement` de forma estricta. Lanza un error con código cerrado si no cumple. */
export function parsePublicAuditPerformanceMeasurementV1(
  input: unknown,
  options: PublicAuditPerformanceMeasurementParseOptionsV1 = {},
): PublicAuditPerformanceMeasurementV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, ROW_KEYS)) invalid();

  const { evidenceRef, profile, status, observedAt, metrics, score, throttling, scoringVersion } = input;
  if (!isPerformanceUuid(evidenceRef)) invalid();
  if (options.evidenceRefs !== undefined && !options.evidenceRefs.includes(evidenceRef)) invalid();
  if (!isOneOf(profile, PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1)) invalid();
  if (throttling !== PUBLIC_AUDIT_PERFORMANCE_THROTTLING_BY_PROFILE_V1[profile]) invalid();
  if (!isOneOf(status, PUBLIC_AUDIT_PERFORMANCE_STATUSES_V1)) invalid();
  if (!isPerformanceCanonicalUtc(observedAt)) invalid();
  if (scoringVersion !== PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1) invalid();
  if (!isPerformancePlainRecord(metrics) || !hasPerformanceExactKeys(metrics, PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1)) invalid();

  const base = {
    evidenceRef,
    profile,
    throttling: PUBLIC_AUDIT_PERFORMANCE_THROTTLING_BY_PROFILE_V1[profile],
    observedAt,
    scoringVersion: PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1,
  } as const;

  if (status === "measured") {
    if (!isPerformanceScore(score)) invalid();
    return { ...base, status, metrics: readMeasuredMetrics(metrics), score };
  }

  // not_measured_budget y not_measured_failed no llevan valores ni puntuación (P5; decisión 7 de la spec de dimensiones).
  if (score !== null || !PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1.every((key) => metrics[key] === null)) invalid();
  return { ...base, status, metrics: emptyMetrics(), score: null };
}

/**
 * Valida el conjunto de filas del informe: exactamente una fila por perfil (móvil y escritorio), sin repetidos.
 */
export function parsePublicAuditPerformanceMeasurementsV1(
  input: unknown,
  options: PublicAuditPerformanceMeasurementParseOptionsV1 = {},
): PublicAuditPerformanceMeasurementV1[] {
  if (!Array.isArray(input) || input.length !== PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1.length) invalid();
  const rows = input.map((row) => parsePublicAuditPerformanceMeasurementV1(row, options));
  const profiles = rows.map((row) => row.profile);
  if (!PUBLIC_AUDIT_PERFORMANCE_PROFILES_V1.every((profile) => profiles.includes(profile))) invalid();
  return rows;
}

function readMeasuredMetrics(metrics: Record<string, unknown>): PublicAuditMeasuredPerformanceV1["metrics"] {
  const result = {} as PublicAuditMeasuredPerformanceV1["metrics"];
  for (const key of PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1) {
    const value = metrics[key];
    if (!isPerformanceMetricValue(value, PUBLIC_AUDIT_PERFORMANCE_METRIC_RANGES_V1[key])) invalid();
    result[key] = value;
  }
  return result;
}

function emptyMetrics(): Record<PublicAuditPerformanceMetricKeyV1, null> {
  const result = {} as Record<PublicAuditPerformanceMetricKeyV1, null>;
  for (const key of PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1) result[key] = null;
  return result;
}

function isPerformanceScore(input: unknown): input is number {
  return isPerformanceMetricValue(input, { ...PUBLIC_AUDIT_PERFORMANCE_SCORE_RANGE_V1, integer: true });
}

function isOneOf<const T extends readonly string[]>(input: unknown, allowed: T): input is T[number] {
  return typeof input === "string" && (allowed as readonly string[]).includes(input);
}

function invalid(): never {
  throw new Error("invalid_public_audit_performance_measurement_v1");
}
