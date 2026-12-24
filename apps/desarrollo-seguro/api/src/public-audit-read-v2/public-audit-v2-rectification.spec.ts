import { describe, expect, it, vi } from "vitest";
import { ServiceUnavailableException } from "@nestjs/common";
import { publicAuditStoredAggregateV2Fixture } from "./public-audit-v2-read.fixture.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";
import { PostgresPublicAuditV2RectificationReader } from "./public-audit-v2-postgres-rectification-reader.js";
import { resolvePublicAuditV2RectificationNoticeEnabled } from "./public-audit-v2-rectification-config.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const ANNOTATED_AT = "2026-12-24T10:00:00.000Z";

const reports = () => ({
  readReportAggregate: vi.fn(async () => publicAuditStoredAggregateV2Fixture()),
  readHistory: vi.fn(),
});

describe("public audit V2 rectification mark", () => {
  it("keeps the notice off by default and accepts only literal values", () => {
    expect(resolvePublicAuditV2RectificationNoticeEnabled({})).toBe(false);
    expect(resolvePublicAuditV2RectificationNoticeEnabled({ DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED: "false" })).toBe(false);
    expect(resolvePublicAuditV2RectificationNoticeEnabled({ DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED: "true" })).toBe(true);
    expect(() => resolvePublicAuditV2RectificationNoticeEnabled({ DS_PUBLIC_AUDIT_V2_RECTIFICATION_NOTICE_ENABLED: "1" }))
      .toThrow("public_audit_v2_rectification_notice_flag_invalid");
  });

  it("returns the report without any mark field when the notice is off", async () => {
    const report = await new PublicAuditV2ReadService(reports(), null).getReport(REPORT_ID);
    expect(report).not.toHaveProperty("rectification");
  });

  it("adds the mark only to an annotated report and keeps the report fields", async () => {
    const plain = await new PublicAuditV2ReadService(reports(), null).getReport(REPORT_ID);
    const readAnnotatedAt = vi.fn(async (): Promise<string | null> => ANNOTATED_AT);
    const service = new PublicAuditV2ReadService(reports(), { readAnnotatedAt });

    await expect(service.getReport(REPORT_ID)).resolves.toEqual({ ...plain, rectification: { annotatedAt: ANNOTATED_AT } });
    expect(readAnnotatedAt).toHaveBeenCalledWith(REPORT_ID);
    readAnnotatedAt.mockResolvedValueOnce(null);
    await expect(service.getReport(REPORT_ID)).resolves.toEqual(plain);
  });

  it("does not serve a report whose mark cannot be read", async () => {
    const service = new PublicAuditV2ReadService(reports(), {
      readAnnotatedAt: vi.fn(async () => { throw new Error("database down"); }),
    });
    await expect(service.getReport(REPORT_ID)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("reads the mark through the audited read function and rejects an invalid row", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ annotated_at: new Date(ANNOTATED_AT) }] })
      .mockResolvedValueOnce({ rows: [{ annotated_at: null }] })
      .mockResolvedValueOnce({ rows: [] });
    const reader = new PostgresPublicAuditV2RectificationReader({ query } as never);

    await expect(reader.readAnnotatedAt(REPORT_ID)).resolves.toBe(ANNOTATED_AT);
    expect(query).toHaveBeenCalledWith(
      "SELECT public.ds_read_public_audit_report_rectification_v1($1::uuid) AS annotated_at",
      [REPORT_ID],
    );
    await expect(reader.readAnnotatedAt(REPORT_ID)).resolves.toBeNull();
    await expect(reader.readAnnotatedAt(REPORT_ID)).rejects.toThrow("public_audit_v2_rectification_row_invalid");
  });
});
