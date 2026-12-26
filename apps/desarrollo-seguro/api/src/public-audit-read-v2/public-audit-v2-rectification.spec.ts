import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { Module, ServiceUnavailableException } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { publicAuditStoredAggregateV2Fixture } from "./public-audit-v2-read.fixture.js";
import { PublicAuditV2ReadService } from "./public-audit-v2-read.service.js";
import { PUBLIC_AUDIT_V2_REPORT_READER } from "./public-audit-v2-read.tokens.js";
import { PostgresPublicAuditV2RectificationReader } from "./public-audit-v2-postgres-rectification-reader.js";
import { resolvePublicAuditV2RectificationNoticeEnabled } from "./public-audit-v2-rectification-config.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const REVIEWED_AT = "2026-12-24T10:00:00.000Z";
const MARKS = [
  { reviewedAt: REVIEWED_AT, element: { kind: "finding" as const, findingCode: "analytics_before_choice" }, siteChange: false },
  { reviewedAt: REVIEWED_AT, element: { kind: "score" as const }, siteChange: false },
  { reviewedAt: REVIEWED_AT, element: null, siteChange: false },
  { reviewedAt: REVIEWED_AT, element: null, siteChange: true },
];

const reports = () => ({
  readReportAggregate: vi.fn(async () => publicAuditStoredAggregateV2Fixture()),
  readHistory: vi.fn(),
  readReportSummary: vi.fn(),
  readSuperseded: vi.fn(async () => false),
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

  it("adds the history only to an annotated report and keeps the report fields", async () => {
    const plain = await new PublicAuditV2ReadService(reports(), null).getReport(REPORT_ID);
    const readRectifications = vi.fn(async () => MARKS);
    const service = new PublicAuditV2ReadService(reports(), { readRectifications });

    await expect(service.getReport(REPORT_ID)).resolves.toEqual({ ...plain, rectifications: MARKS });
    expect(readRectifications).toHaveBeenCalledWith(REPORT_ID);
    readRectifications.mockResolvedValueOnce([]);
    await expect(service.getReport(REPORT_ID)).resolves.toEqual(plain);
  });

  it("lets Nest build the service with only the report reader, as compiled with decorator metadata", async () => {
    // Lo que emite tsc para una interfaz; Vitest no genera estos metadatos por sí solo.
    Reflect.defineMetadata("design:paramtypes", [Object, Object], PublicAuditV2ReadService);
    @Module({ providers: [PublicAuditV2ReadService, { provide: PUBLIC_AUDIT_V2_REPORT_READER, useValue: reports() }] })
    class CompiledMetadataTestModule {}

    const app = await NestFactory.createApplicationContext(CompiledMetadataTestModule, { logger: false, abortOnError: false });
    await expect(app.get(PublicAuditV2ReadService).getReport(REPORT_ID)).resolves.not.toHaveProperty("rectifications");
    await app.close();
  });

  it("does not serve a report whose mark cannot be read", async () => {
    const service = new PublicAuditV2ReadService(reports(), {
      readRectifications: vi.fn(async () => { throw new Error("database down"); }),
    });
    await expect(service.getReport(REPORT_ID)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it("reads the marks through the audited read function and rejects an invalid row", async () => {
    const reviewed_at = new Date(REVIEWED_AT);
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        { reviewed_at, element_kind: "finding", finding_code: "analytics_before_choice", site_change: false },
        { reviewed_at, element_kind: "score", finding_code: null, site_change: false },
        { reviewed_at, element_kind: null, finding_code: null, site_change: false },
        { reviewed_at, element_kind: null, finding_code: null, site_change: true },
      ],
    });
    const reader = new PostgresPublicAuditV2RectificationReader({ query } as never);

    await expect(reader.readRectifications(REPORT_ID)).resolves.toEqual(MARKS);
    expect(query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_report_rectifications_v1($1::uuid)",
      [REPORT_ID],
    );
    for (const row of [
      { reviewed_at: null, element_kind: null, finding_code: null, site_change: false },
      { reviewed_at, element_kind: "other", finding_code: null, site_change: false },
      { reviewed_at, element_kind: "finding", finding_code: null, site_change: false },
      { reviewed_at, element_kind: "score", finding_code: "analytics_before_choice", site_change: false },
      { reviewed_at, element_kind: null, finding_code: null },
      { reviewed_at, element_kind: "score", finding_code: null, site_change: true },
    ]) {
      query.mockResolvedValueOnce({ rows: [row] });
      await expect(reader.readRectifications(REPORT_ID)).rejects.toThrow("public_audit_v2_rectification_row_invalid");
    }
  });
});

describe("public audit V2 superseded report", () => {
  it("adds the historic mark only to a superseded report", async () => {
    const reader = reports();
    const service = new PublicAuditV2ReadService(reader, null);

    await expect(service.getReport(REPORT_ID)).resolves.not.toHaveProperty("historic");
    reader.readSuperseded.mockResolvedValueOnce(true);
    await expect(service.getReport(REPORT_ID)).resolves.toHaveProperty("historic", true);
    expect(reader.readSuperseded).toHaveBeenCalledWith(REPORT_ID);
  });

  it("does not serve the report when its standing cannot be read", async () => {
    const reader = reports();
    reader.readSuperseded.mockRejectedValueOnce(new Error("database detail"));

    await expect(new PublicAuditV2ReadService(reader, null).getReport(REPORT_ID))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
