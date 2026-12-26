import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { PostgresPublicAuditV2ReportReader } from "./public-audit-v2-postgres-reader.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const ROW = {
  report_id: REPORT_ID,
  hostname: "example.org",
  status: "complete",
  completed_at: new Date("2026-09-01T10:00:00.000Z"),
  summary_code: "audit_complete",
  score_value: 80,
  methodology: "current",
  score_note: null,
  report_sha256: "a".repeat(64),
};
const SUMMARY = {
  contractVersion: "public-audit-report-summary-v1",
  reportId: REPORT_ID,
  hostname: "example.org",
  status: "complete",
  completedAt: "2026-09-01T10:00:00.000Z",
  summaryCode: "audit_complete",
  score: 80,
  methodology: "current",
  scoreNote: null,
  reportSha256: "a".repeat(64),
};

function service(readReportSummary: (id: string) => Promise<unknown>) {
  return new PublicAuditV2ReadService({ readReportAggregate: vi.fn(), readHistory: vi.fn(), readSuperseded: vi.fn(async () => false), readReportSummary });
}

describe("public audit report summary read", () => {
  it("projects the database row from the public summary function", async () => {
    const query = vi.fn(async () => ({ rows: [ROW] }));
    const reader = new PostgresPublicAuditV2ReportReader({ query: query as never });

    await expect(reader.readReportSummary(REPORT_ID)).resolves.toEqual(SUMMARY);
    expect(query).toHaveBeenCalledWith("SELECT * FROM public.ds_read_public_audit_report_summary($1::uuid)", [REPORT_ID]);
  });

  it("serves the contract and answers not found when there is no public summary", async () => {
    await expect(service(async () => SUMMARY).getReportSummary(REPORT_ID)).resolves.toEqual(SUMMARY);
    await expect(service(async () => null).getReportSummary(REPORT_ID)).rejects.toThrow(NotFoundException);
  });

  it.each([
    { ...SUMMARY, url: "https://example.org/secret" },
    { ...SUMMARY, reportId: "123e4567-e89b-42d3-a456-426614174201" },
  ])("fails closed on an invalid stored summary", async (stored) => {
    await expect(service(async () => stored).getReportSummary(REPORT_ID)).rejects.toThrow(ServiceUnavailableException);
  });

  it("adds the rectification marks, which survive the report, and fails closed if they cannot be read", async () => {
    const marks = [{ reviewedAt: "2026-09-02T10:00:00.000Z", element: { kind: "score" as const }, siteChange: false }];
    const reports = { readReportAggregate: vi.fn(), readHistory: vi.fn(), readSuperseded: vi.fn(async () => false), readReportSummary: vi.fn(async () => SUMMARY) };
    const readRectifications = vi.fn(async () => marks);
    const marked = new PublicAuditV2ReadService(reports, { readRectifications });

    await expect(marked.getReportSummary(REPORT_ID)).resolves.toEqual({ ...SUMMARY, rectifications: marks });
    expect(readRectifications).toHaveBeenCalledWith(REPORT_ID);
    readRectifications.mockResolvedValueOnce([]);
    await expect(marked.getReportSummary(REPORT_ID)).resolves.toEqual(SUMMARY);
    readRectifications.mockRejectedValueOnce(new Error("database down"));
    await expect(marked.getReportSummary(REPORT_ID)).rejects.toThrow(ServiceUnavailableException);
  });

  it("rejects an invalid identifier without reading", async () => {
    const read = vi.fn();
    await expect(service(read).getReportSummary("x")).rejects.toThrow("invalid_public_audit_v2_report_id");
    expect(read).not.toHaveBeenCalled();
  });
});
