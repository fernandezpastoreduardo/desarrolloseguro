import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { PostgresPublicAuditV2ReportReader } from "./public-audit-v2-postgres-reader.js";

const ROW = {
  report_id: "123e4567-e89b-42d3-a456-426614174200",
  hostname: "example.org",
  profile_version: "public-audit-v1",
  status: "complete",
  completed_at: new Date("2026-12-11T10:01:00.000Z"),
  score_value: 100,
  report_json: {
    policyVersion: "public-audit-published-report-v2",
    reportId: "123e4567-e89b-42d3-a456-426614174200",
    runId: "123e4567-e89b-42d3-a456-426614174223",
    hostname: "example.org",
    profileVersion: "public-audit-v1",
    status: "complete",
    completedAt: "2026-12-11T10:01:00.000Z",
    score: { value: 100 },
  },
  run_json: { policyVersion: "public-audit-run-v2" },
  capture_facts_json: { contractVersion: 2 },
};

describe("PostgresPublicAuditV2ReportReader", () => {
  it("uses the public read functions and projects V2 sidecars as an aggregate", async () => {
    const query = vi.fn(async () => ({ rows: [ROW] }));
    const reader = new PostgresPublicAuditV2ReportReader({ query: asPoolQuery(query) });

    await expect(reader.readReportAggregate(ROW.report_id)).resolves.toEqual({
      contractVersion: "public-audit-stored-aggregate-v2",
      report: ROW.report_json,
      run: ROW.run_json,
      captureFacts: ROW.capture_facts_json,
    });
    expect(query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)",
      [ROW.report_id],
    );
  });

  it("queries a bounded history and preserves database order", async () => {
    const query = vi.fn(async () => ({ rows: [ROW] }));
    const reader = new PostgresPublicAuditV2ReportReader({ query: asPoolQuery(query) });

    await expect(reader.readHistory("example.org", 12)).resolves.toEqual([{
      contractVersion: "public-audit-stored-aggregate-v2",
      report: ROW.report_json,
      run: ROW.run_json,
      captureFacts: ROW.capture_facts_json,
    }]);
    expect(query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_v2_history($1, $2)",
      ["example.org", 12],
    );
  });

  it("returns legacy V1 payloads for the service to exclude and rejects mismatched row metadata", async () => {
    const legacyRow = {
      ...ROW,
      report_json: {
        ...ROW.report_json,
        policyVersion: "public-audit-published-report-v1",
      },
      run_json: null,
      capture_facts_json: null,
    };
    const reader = new PostgresPublicAuditV2ReportReader({ query: asPoolQuery(vi.fn(async () => ({ rows: [legacyRow] }))) });
    await expect(reader.readHistory("example.org", 12)).resolves.toEqual([legacyRow.report_json]);

    const invalidReader = new PostgresPublicAuditV2ReportReader({
      query: asPoolQuery(vi.fn(async () => ({ rows: [{ ...ROW, hostname: "other.example.org" }] }))),
    });
    await expect(invalidReader.readReportAggregate(ROW.report_id)).rejects.toThrow("public_audit_v2_report_row_invalid");
  });

  it("una fila incoherente no tumba la lista: la marca con su comprobación (H1)", async () => {
    const broken = { ...ROW, score_value: 1 };
    const reader = new PostgresPublicAuditV2ReportReader({ query: asPoolQuery(vi.fn(async () => ({ rows: [broken, ROW] }))) });

    const records = await reader.readHistory("example.org", 12);
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({ contractVersion: "public-audit-unreadable-row-v1", reportId: ROW.report_id, hostname: ROW.hostname, check: "score_value" });
  });

  it("rejects unsafe limits before querying", async () => {
    const query = vi.fn();
    const reader = new PostgresPublicAuditV2ReportReader({ query: asPoolQuery(query) });

    await expect(reader.readHistory("example.org", 13)).rejects.toThrow("public_audit_v2_history_limit_invalid");
    expect(query).not.toHaveBeenCalled();
  });
});

function asPoolQuery(query: ReturnType<typeof vi.fn>): Pool["query"] {
  return query as unknown as Pool["query"];
}
