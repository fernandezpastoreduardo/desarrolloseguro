import { TLS_PROBE_ERROR_CODES } from "./public-evidence.js";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";

export type DomainV5PerformanceEvidenceValue = boolean | number | string;

export type DomainV5PerformanceStatus =
  | "pass"
  | "fail"
  | "unknown"
  | "not_applicable";

const MAX_EVIDENCE_COUNT = 100_000;
const MAX_TRANSFER_BYTES = 64 * 1024 * 1024;

const PERFORMANCE_EVIDENCE_RULES = {
  inspected: "boolean",
  responseTimeMs: "count",
  responseBytes: "response_bytes",
  probeErrorCode: "probe_error_code",
  mobileFcpMs: "performance_ms",
  mobileSpeedIndexMs: "performance_ms",
  mobileScoreModelVersion: "score_model",
  mobileLcpMs: "performance_ms",
  mobileClsMilli: "performance_cls_milli",
  mobileTbtMs: "performance_ms",
  mobileTtfbMs: "performance_ms",
  mobileTransferBytes: "performance_bytes",
  mobileScore: "performance_score",
  mobileDiagnosticCode: "diagnostic_code",
  mobileMissingMetricsMask: "count",
  desktopFcpMs: "performance_ms",
  desktopLcpMs: "performance_ms",
  desktopClsMilli: "performance_cls_milli",
  desktopTbtMs: "performance_ms",
  desktopTtfbMs: "performance_ms",
  desktopTransferBytes: "performance_bytes",
  desktopScore: "performance_score",
  desktopDiagnosticCode: "diagnostic_code",
  desktopMissingMetricsMask: "count",
} as const;

const DIAGNOSTIC_CODES = [
  "observation_budget_exhausted",
  "observation_stopped_early",
  "request_budget_exceeded",
  "required_measurement_missing",
  "browser_timeout",
  "browser_observation_error",
] as const;

export const DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE = [
  "mobileFcpMs",
  "mobileSpeedIndexMs",
  "mobileScoreModelVersion",
  "mobileLcpMs",
  "mobileClsMilli",
  "mobileTbtMs",
  "mobileTtfbMs",
  "mobileTransferBytes",
  "mobileScore",
  "desktopFcpMs",
  "desktopLcpMs",
  "desktopClsMilli",
  "desktopTbtMs",
  "desktopTtfbMs",
  "desktopTransferBytes",
  "desktopScore",
] as const;

/** Sanitizes the current allowlist for the domain-v5 performance check. */
export function sanitizeDomainV5PerformanceEvidence(
  input: unknown,
): Record<string, DomainV5PerformanceEvidenceValue> {
  if (!isPlainRecord(input)) throw new Error("scan_evidence_invalid");

  const sanitized: Record<string, DomainV5PerformanceEvidenceValue> = {};
  for (const [key, value] of Object.entries(input)) {
    const rule = PERFORMANCE_EVIDENCE_RULES[key as keyof typeof PERFORMANCE_EVIDENCE_RULES];
    if (!rule) continue;

    if (rule === "boolean" && typeof value === "boolean") {
      sanitized[key] = value;
      continue;
    }
    if (rule === "count" && isSafeCount(value)) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "response_bytes" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= MAX_PUBLIC_PAGE_RESPONSE_BYTES
    ) {
      sanitized[key] = value;
      continue;
    }
    if (rule === "performance_ms" && isSafeIntegerAtLeastZero(value)) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_bytes" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= MAX_TRANSFER_BYTES
    ) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_cls_milli" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= 100_000
    ) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "performance_score" &&
      isSafeIntegerAtLeastZero(value) &&
      value <= 100
    ) {
      sanitized[key] = value;
      continue;
    }
    if (rule === "score_model" && value === "lighthouse-13.6.0") {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "probe_error_code" &&
      typeof value === "string" &&
      TLS_PROBE_ERROR_CODES.includes(value as (typeof TLS_PROBE_ERROR_CODES)[number])
    ) {
      sanitized[key] = value;
      continue;
    }
    if (
      rule === "diagnostic_code" &&
      typeof value === "string" &&
      DIAGNOSTIC_CODES.includes(value as (typeof DIAGNOSTIC_CODES)[number])
    ) {
      sanitized[key] = value;
      continue;
    }
    throw new Error("scan_evidence_invalid");
  }
  return sanitized;
}

/** Preserves the existing domain-v5 status rule after evidence sanitization. */
export function resolveDomainV5PerformanceStatus(
  submittedStatus: DomainV5PerformanceStatus,
  sanitizedEvidence: Record<string, DomainV5PerformanceEvidenceValue>,
): DomainV5PerformanceStatus {
  if (
    submittedStatus === "fail" &&
    typeof sanitizedEvidence.responseTimeMs === "number" &&
    sanitizedEvidence.responseTimeMs > 2_500
  ) {
    return "fail";
  }
  if (!hasCompletePerformanceEvidence(sanitizedEvidence)) return "unknown";
  if (submittedStatus === "not_applicable") return "unknown";
  return submittedStatus;
}

export function hasCompletePerformanceEvidence(
  evidence: Record<string, DomainV5PerformanceEvidenceValue>,
): boolean {
  return DOMAIN_V5_PERFORMANCE_REQUIRED_EVIDENCE.every((key) => key in evidence);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function isSafeIntegerAtLeastZero(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isSafeCount(value: unknown): value is number {
  return isSafeIntegerAtLeastZero(value) && value <= MAX_EVIDENCE_COUNT;
}
