import {
  SCAN_FAILURE_CODES,
  parseFirstEntryPolicyAccess,
  parseInternalAuditPublicSummary,
  parseLegalCookieFindings,
  parsePrivacyAssessment,
  parseProcessorTransparencyAssessment,
  parsePublicPolicyTransparencyAssessment,
  parsePublicServiceComparison,
  parseScanFailureDiagnostic,
  projectPublicEvidence,
} from "@desarrolloseguro/core";
import type { ScanFailureCode } from "@desarrolloseguro/core";
import { parsePublicBetaCertification } from "./public-beta-certification-reader.js";
import { parsePersistedInternalAuditDiagnostic } from "./internal-audit-diagnostic-persistence.js";
import type { ScanEnrollment } from "./scan-admission-contract.js";
import type {
  PublicDomainSnapshot,
  PublicScanJobSnapshot,
  PublicScanReport,
  PublicScanReportCheck,
} from "./scan-store.js";

const PROFILE_VERSIONS = [
  "controls-v1",
  "controls-v2",
  "controls-v3",
  "transport-v1",
  "domain-v1",
  "domain-v2",
  "domain-v3",
  "domain-v4",
  "domain-v5",
] as const;
const CHECK_STATUSES = ["pass", "fail", "unknown", "not_applicable"] as const;
const ENROLLMENTS = ["monitored", "on_demand"] as const;
const TRIGGERS = ["scheduled", "requested"] as const;
const VERDICTS = ["pass", "fail", "inconclusive"] as const;
export const PUBLIC_SCAN_SEVERITIES = ["critical", "high", "medium", "low", "info"] as const;
const INVALID_PUBLIC_REPORT_ROW = "invalid_public_report_row";

export function parsePublicScanReport(row: Record<string, unknown>): PublicScanReport {
  if (row.report_vantage !== "same_vps") {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const checks = parsePublicChecks(row.checks);
  const privacyAssessment = row.report_privacy_assessment == null
    ? null
    : parsePrivacyAssessment(row.report_privacy_assessment);
  if (row.report_privacy_assessment != null && !privacyAssessment) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const processorTransparencyAssessment = row.report_processor_transparency == null
    ? null
    : parseProcessorTransparencyAssessment(row.report_processor_transparency);
  if (row.report_processor_transparency != null && !processorTransparencyAssessment) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  if (
    processorTransparencyAssessment?.inventory &&
    processorTransparencyAssessment.inventory.hostname !== row.report_hostname
  ) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const internalAuditDiagnostic = row.report_internal_audit_diagnostic == null
    ? null
    : parsePersistedInternalAuditDiagnostic(row.report_internal_audit_diagnostic);
  if (
    (row.report_internal_audit_diagnostic != null && !internalAuditDiagnostic) ||
    (internalAuditDiagnostic && row.report_hostname !== "grumphya.com")
  ) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const publicPolicyTransparencyAssessment = row.report_public_policy_transparency == null
    ? null
    : parsePublicPolicyTransparencyAssessment(row.report_public_policy_transparency);
  if (row.report_public_policy_transparency != null && !publicPolicyTransparencyAssessment) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const publicServiceComparison = row.report_public_service_comparison == null
    ? null
    : parsePublicServiceComparison(row.report_public_service_comparison);
  if (row.report_public_service_comparison != null && !publicServiceComparison) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const legalCookieFindings = row.report_legal_cookie_findings == null
    ? undefined
    : parseLegalCookieFindings(row.report_legal_cookie_findings);
  if (row.report_legal_cookie_findings != null && !legalCookieFindings) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const providerCatalogVersion = row.report_provider_catalog_version ?? null;
  if (
    providerCatalogVersion !== null &&
    (typeof providerCatalogVersion !== "string" || !/^[a-f0-9]{64}$/u.test(providerCatalogVersion))
  ) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const firstEntryPolicyAccess = row.report_first_entry_policy_access == null
    ? null
    : parseFirstEntryPolicyAccess(row.report_first_entry_policy_access);
  if (row.report_first_entry_policy_access != null && !firstEntryPolicyAccess) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const internalAuditSummary = row.report_internal_audit_summary == null
    ? null
    : parseInternalAuditPublicSummary(row.report_internal_audit_summary);
  if (
    (row.report_internal_audit_summary != null && !internalAuditSummary) ||
    (internalAuditSummary && row.report_hostname !== "grumphya.com")
  ) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  const isAliasReport = checks.some((check) =>
    check.controlId === "DS-HTTP-01" && check.method === "GET" &&
    typeof check.evidence.canonicalHostname === "string",
  );
  return {
    id: requireString(row.report_id),
    hostname: requireString(row.report_hostname),
    profileVersion: parseProfileVersion(row.report_profile_version),
    scannerVersion: requireString(row.report_scanner_version),
    vantage: "same_vps",
    trigger: parseOneOf(row.report_trigger, TRIGGERS),
    startedAt: parseDate(row.report_started_at),
    completedAt: parseDate(row.report_completed_at),
    expiresAt: parseDate(row.report_expires_at),
    verdict: parseOneOf(row.report_verdict, VERDICTS),
    scope: parseStringArray(row.report_scope),
    checks,
    certification: isAliasReport ? null : parsePublicBetaCertification(row),
    privacyAssessment,
    processorTransparencyAssessment,
    publicPolicyTransparencyAssessment,
    publicServiceComparison,
    providerCatalogVersion,
    firstEntryPolicyAccess,
    ...(legalCookieFindings?.length ? { legalCookieFindings } : {}),
    internalAuditSummary,
    internalAuditDiagnostic,
  };
}

export function parsePublicScanFailure(
  row: Record<string, unknown>,
): PublicDomainSnapshot["lastFailure"] | PublicScanJobSnapshot["lastFailure"] {
  if (row.last_failure_code == null && row.last_failure_at == null) return null;
  return {
    code: parseOneOf(mapPublicScanFailureCode(row.last_failure_code), SCAN_FAILURE_CODES) as ScanFailureCode,
    failedAt: parseDate(row.last_failure_at),
    diagnostic: row.last_failure_diagnostic == null ? null : parseScanFailureDiagnostic(row.last_failure_diagnostic),
  };
}

export function parseProfileVersion(value: unknown): string {
  return parseOneOf(value, PROFILE_VERSIONS);
}

export function parseEnrollment(value: unknown): ScanEnrollment {
  return parseOneOf(value, ENROLLMENTS);
}

export function parseDate(value: unknown): Date {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  return date;
}

export function parseOneOf<const T extends readonly string[]>(
  value: unknown,
  allowedValues: T,
): T[number] {
  if (typeof value !== "string" || !allowedValues.includes(value)) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  return value as T[number];
}

export function requireString(value: unknown): string {
  if (typeof value !== "string") throw new Error(INVALID_PUBLIC_REPORT_ROW);
  return value;
}

function parsePublicChecks(value: unknown): PublicScanReportCheck[] {
  if (!Array.isArray(value)) throw new Error(INVALID_PUBLIC_REPORT_ROW);
  return value.map((item) => {
    if (!isPlainRecord(item)) throw new Error(INVALID_PUBLIC_REPORT_ROW);
    const controlId = requireString(item.controlId);
    return {
      controlId,
      status: parseOneOf(item.status, CHECK_STATUSES),
      required: requireBoolean(item.required),
      severity: parseOneOf(item.severity, PUBLIC_SCAN_SEVERITIES),
      observedAt: parseDate(item.observedAt),
      targetPath: requireString(item.targetPath),
      method: requireString(item.method),
      summary: requireString(item.summary),
      limitation: requireString(item.limitation),
      evidence: projectPublicEvidence(controlId, item.evidence),
    };
  });
}

function parseStringArray(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(INVALID_PUBLIC_REPORT_ROW);
  }
  return value;
}

function requireBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") throw new Error(INVALID_PUBLIC_REPORT_ROW);
  return value;
}

function mapPublicScanFailureCode(value: unknown): unknown {
  return value === "worker_lease_expired" ? "executor_failed" : value;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}
