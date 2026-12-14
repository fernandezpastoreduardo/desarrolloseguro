import { describe, expect, it } from "vitest";
import { toInternalAuditPublicSummary } from "@desarrolloseguro/core";
import {
  parsePublicScanFailure,
  parsePublicScanReport,
} from "./public-scan-row-parser.js";

const REPORT_ROW = {
  report_id: "report-1",
  report_hostname: "example.com",
  report_profile_version: "domain-v5",
  report_scanner_version: "scanner-v1",
  report_vantage: "same_vps",
  report_trigger: "requested",
  report_started_at: new Date("2026-11-30T10:00:00.000Z"),
  report_completed_at: new Date("2026-11-30T10:01:00.000Z"),
  report_expires_at: new Date("2026-11-30T11:01:00.000Z"),
  report_verdict: "inconclusive",
  report_scope: ["/careers?campaign=summer"],
  checks: [{
    controlId: "DS-HTTP-01",
    status: "unknown",
    required: true,
    severity: "high",
    observedAt: new Date("2026-11-30T10:01:00.000Z"),
    targetPath: "/careers?campaign=summer",
    method: "GET",
    summary: "No se completó la comprobación.",
    limitation: "",
    evidence: { statusCode: 200, privateValue: "secret" },
  }],
};

describe("public scan row parser", () => {
  it("maps a valid report row and exposes only allowlisted evidence", () => {
    const report = parsePublicScanReport(REPORT_ROW);

    expect(report).toMatchObject({
      id: "report-1",
      hostname: "example.com",
      profileVersion: "domain-v5",
      verdict: "inconclusive",
      scope: ["/careers?campaign=summer"],
      checks: [{
        controlId: "DS-HTTP-01",
        evidence: { statusCode: 200 },
      }],
      certification: null,
      privacyAssessment: null,
      internalAuditSummary: null,
    });
    expect(report.checks[0]?.evidence).not.toHaveProperty("privateValue");
    expect(JSON.stringify(report)).not.toContain("secret");
  });

  it.each([
    { report_vantage: "remote" },
    { report_profile_version: "unknown-profile" },
    { report_trigger: "manual-unknown" },
    { report_verdict: "unknown-verdict" },
    { report_scope: ["/", 4] },
    { checks: [{ ...REPORT_ROW.checks[0], required: "yes" }] },
  ])("rejects malformed report rows", (override) => {
    expect(() => parsePublicScanReport({ ...REPORT_ROW, ...override }))
      .toThrow("invalid_public_report_row");
  });

  it("maps expired worker leases and preserves the public failure shape", () => {
    expect(parsePublicScanFailure({
      last_failure_code: "worker_lease_expired",
      last_failure_at: new Date("2026-11-30T10:02:00.000Z"),
      last_failure_diagnostic: null,
    })).toEqual({
      code: "executor_failed",
      failedAt: new Date("2026-11-30T10:02:00.000Z"),
      diagnostic: null,
    });
  });

  it("parses a structured rejected-check diagnostic without accepting raw detail", () => {
    expect(parsePublicScanFailure({
      last_failure_code: "executor_failed",
      last_failure_at: new Date("2026-11-30T10:02:00.000Z"),
      last_failure_diagnostic: {
        stage: "result_assembly",
        code: "scan_evidence_invalid",
        checkFailure: {
          controlId: "DS-QUAL-02",
          status: "fail",
          probeErrorCode: "response_size_limit_exceeded",
        },
        rawMessage: "drop this field",
      },
    })).toEqual({
      code: "executor_failed",
      failedAt: new Date("2026-11-30T10:02:00.000Z"),
      diagnostic: {
        stage: "result_assembly",
        code: "scan_evidence_invalid",
        checkFailure: {
          controlId: "DS-QUAL-02",
          status: "fail",
          probeErrorCode: "response_size_limit_exceeded",
        },
      },
    });
  });

  it("keeps internal audit summaries restricted to Grumphya report rows", () => {
    const internalAuditSummary = toInternalAuditPublicSummary(null);
    expect(() => parsePublicScanReport({
      ...REPORT_ROW,
      report_internal_audit_summary: internalAuditSummary,
    })).toThrow("invalid_public_report_row");
    expect(parsePublicScanReport({
      ...REPORT_ROW,
      report_hostname: "grumphya.com",
      report_internal_audit_summary: internalAuditSummary,
    }).internalAuditSummary).toEqual(internalAuditSummary);
  });

  it.each([
    { last_failure_code: null, last_failure_at: null },
    { last_failure_code: "permission-denied", last_failure_at: new Date("2026-11-30T10:02:00.000Z") },
    { last_failure_code: "executor_failed", last_failure_at: "not-a-date" },
  ])("preserves null failures and rejects invalid failure rows", (row) => {
    if (row.last_failure_code === null) {
      expect(parsePublicScanFailure(row)).toBeNull();
    } else {
      expect(() => parsePublicScanFailure(row)).toThrow("invalid_public_report_row");
    }
  });
});
