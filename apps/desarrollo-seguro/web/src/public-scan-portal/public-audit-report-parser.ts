import {
  normalizeHostname,
  parsePublicAuditPublishedReportV1,
  type PublicAuditPublishedReportV1,
} from "@desarrolloseguro/core";

const INVALID_REPORT = "public_audit_report_invalid";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/** Parse only the new published DTO and optionally bind it to a route identity. */
export function parsePublicAuditReportResponse(
  input: unknown,
  expectedReportId?: string,
  expectedHostname?: string,
): PublicAuditPublishedReportV1 {
  try {
    const report = parsePublicAuditPublishedReportV1(input);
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
    return normalizeHostname(input);
  } catch {
    invalid();
  }
}

function invalid(): never {
  throw new Error(INVALID_REPORT);
}
