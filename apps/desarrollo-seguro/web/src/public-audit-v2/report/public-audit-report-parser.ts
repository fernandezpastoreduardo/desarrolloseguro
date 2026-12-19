import {
  parsePublicAuditPublishedReportV1,
  type PublicAuditPublishedReportV1,
} from "@desarrolloseguro/core/public-audit-published-report-v1";
import {
  parsePublicAuditPublicReportV2,
  PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core/public-audit-published-report-v2";
import { normalizePublicAuditHostname } from "@desarrolloseguro/core/public-audit-hostname";

const INVALID_REPORT = "public_audit_report_invalid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/** Parse only the new published DTO and optionally bind it to a route identity. */
export function parsePublicAuditReportResponse(
  input: unknown,
  expectedReportId?: string,
  expectedHostname?: string,
): PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 {
  try {
    if (!isRecord(input)) invalid();
    const policyVersion = input.policyVersion;
    const report = policyVersion === PUBLIC_AUDIT_PUBLISHED_REPORT_VERSION_V2
      ? parsePublicAuditPublicReportV2(input)
      : policyVersion === "public-audit-published-report-v1"
        ? parsePublicAuditPublishedReportV1(input)
        : invalid();
    if (expectedReportId !== undefined && (!UUID.test(expectedReportId) || report.reportId !== expectedReportId)) invalid();
    if (expectedHostname !== undefined && normalizeExpectedHostname(expectedHostname) !== report.hostname) invalid();
    if (report.profileVersion !== "public-audit-v1") invalid();
    return report;
  } catch {
    invalid();
  }
}

function normalizeExpectedHostname(input: string): string {
  try {
    return normalizePublicAuditHostname(input);
  } catch {
    invalid();
  }
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input);
}

function invalid(): never {
  throw new Error(INVALID_REPORT);
}
