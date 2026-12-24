import { describe, expect, it } from "vitest";
import { parsePublicAuditReportSummaryV1 } from "./public-audit-report-summary-v1.js";

const SUMMARY = {
  contractVersion: "public-audit-report-summary-v1",
  reportId: "123e4567-e89b-42d3-a456-426614174200",
  hostname: "example.org",
  status: "complete",
  completedAt: "2026-09-01T10:00:00.000Z",
  summaryCode: "audit_complete",
  score: 80,
  methodology: "current",
  scoreNote: null,
  reportSha256: "a".repeat(64),
} as const;

describe("public audit report summary contract", () => {
  it.each([
    SUMMARY,
    { ...SUMMARY, score: null, scoreNote: "provisional_http" },
    { ...SUMMARY, scoreNote: "provisional", status: "incomplete" },
  ])("accepts %o", (input) => {
    expect(parsePublicAuditReportSummaryV1(input)).toEqual(input);
  });

  it.each([
    { ...SUMMARY, url: "https://example.org/privacy" },
    { ...SUMMARY, contractVersion: "public-audit-report-summary-v2" },
    { ...SUMMARY, reportId: "x" },
    { ...SUMMARY, completedAt: "2026-09-01" },
    { ...SUMMARY, summaryCode: "free text" },
    { ...SUMMARY, score: 101 },
    { ...SUMMARY, score: 50, scoreNote: "provisional_http" },
    { ...SUMMARY, reportSha256: "A".repeat(64) },
    { ...SUMMARY, status: "failed" },
    null,
  ])("rejects %o", (input) => {
    expect(() => parsePublicAuditReportSummaryV1(input)).toThrow("public_audit_report_summary_invalid");
  });
});
