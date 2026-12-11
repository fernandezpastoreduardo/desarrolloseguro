import { describe, expect, it } from "vitest";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "./public-audit-report-test-fixture.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";

describe("public audit report parser", () => {
  it("parses the dedicated DTO and binds the expected report and exact hostname", () => {
    const report = parsePublicAuditReportResponse(publicAuditReportFixture(), REPORT_ID, "example.org");
    expect(report).toMatchObject({ reportId: REPORT_ID, hostname: "example.org", profileVersion: "public-audit-v1" });
  });

  it("accepts a safe incomplete report without a score", () => {
    const mode = "incomplete" as const;
    const report = parsePublicAuditReportResponse(publicAuditReportFixture(mode), REPORT_ID, "example.org");
    expect(report.status).toBe(mode);
    expect(report.score).toMatchObject({ state: "not_evaluable", value: null });
  });

  it("dispatches V2 by policyVersion while retaining the shared V1 profile and route binding", () => {
    const report = publicAuditReportV2Fixture();
    expect(parsePublicAuditReportResponse(report, REPORT_ID, "EXAMPLE.ORG.")).toMatchObject({
      reportId: REPORT_ID,
      hostname: "example.org",
      profileVersion: "public-audit-v1",
      policyVersion: "public-audit-published-report-v2",
    });
    expect(() => parsePublicAuditReportResponse({ ...report, run: {} })).toThrow("public_audit_report_invalid");
    expect(() => parsePublicAuditReportResponse(report, "123e4567-e89b-42d3-a456-426614174201")).toThrow("public_audit_report_invalid");
  });

  it("rejects a raw field, report id mismatch, or exact-host mismatch", () => {
    const raw = { ...publicAuditReportFixture(), rawPayload: "cookie=secret" };
    expect(() => parsePublicAuditReportResponse(raw)).toThrow("public_audit_report_invalid");
    expect(() => parsePublicAuditReportResponse(publicAuditReportFixture(), "123e4567-e89b-42d3-a456-426614174201")).toThrow("public_audit_report_invalid");
    expect(() => parsePublicAuditReportResponse(publicAuditReportFixture(), REPORT_ID, "other.example.org")).toThrow("public_audit_report_invalid");
  });

  it.each([
    "http://desarrolloseguro.org/metodologia.html",
    "https://desarrolloseguro.org/metodologia.html?token=secret",
    "https://desarrolloseguro.org/metodologia.html#fragment",
  ])("rejects source URL outside reviewed HTTPS path rules: %s", (url) => {
    const report = publicAuditReportFixture();
    (report.sources as Array<{ url: string }>)[0]!.url = url;
    expect(() => parsePublicAuditReportResponse(report)).toThrow("public_audit_report_invalid");
  });
});
