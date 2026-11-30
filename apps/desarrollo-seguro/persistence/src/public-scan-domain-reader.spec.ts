import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import type { PublicScanReport } from "./scan-store.js";
import { PostgresPublicScanDomainReader } from "./public-scan-domain-reader.js";

describe("PostgresPublicScanDomainReader", () => {
  it("returns null when the hostname has no registered domain row", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const reader = new PostgresPublicScanDomainReader(makePool(query), vi.fn());

    await expect(reader.read("example.net", null, null)).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("WHERE domains.hostname = $1"), [
      "example.net", null, null,
    ]);
  });

  it("uses the requested path and URL as domain-v5 scope and keeps the report joins", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [baseRow()] });
    const reader = new PostgresPublicScanDomainReader(makePool(query), vi.fn());

    await reader.read("example.net", "/jobs?role=designer", "https://example.net/jobs?role=designer");

    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(parameters).toEqual([
      "example.net",
      "/jobs?role=designer",
      "https://example.net/jobs?role=designer",
    ]);
    expect(sql).toContain("ELSE 'domain-v5' END AS profile_version");
    expect(sql).toContain("target_url = $3");
    expect(sql).toContain("scope_json @> jsonb_build_array($2::text)");
    expect(sql).toContain("AND $3::text IS NULL");
    expect(sql).toContain("AND (profile_version <> 'domain-v5' OR trigger = 'scheduled')");
    expect(sql).toContain("ds_scan_internal_audit_public_summaries");
    expect(sql).toContain("internal_audit_row.summary_json AS report_internal_audit_summary");
  });

  it("maps snapshot fields and delegates a persisted report to the injected parser", async () => {
    const mappedReport = { id: "report-id" } as PublicScanReport;
    const mapReport = vi.fn().mockReturnValue(mappedReport);
    const row = baseRow({
      report_id: "report-id",
      opted_out_at: new Date("2026-11-30T10:00:00.000Z"),
      active_job_id: "job-id",
      active_progress: {
        policyVersion: "public-audit-progress-v1",
        aspects: { ethics: "complete", privacy: "running", security: "pending", performance: "pending" },
      },
    });
    const reader = new PostgresPublicScanDomainReader(
      makePool(vi.fn().mockResolvedValue({ rows: [row] })),
      mapReport,
    );

    const snapshot = await reader.read("example.net", null, null);

    expect(snapshot).toEqual({
      hostname: "example.net",
      enrollment: "on_demand",
      profileVersion: "domain-v5",
      optedOut: true,
      activeJobId: "job-id",
      activeProgress: {
        policyVersion: "public-audit-progress-v1",
        aspects: { ethics: "complete", privacy: "running", security: "pending", performance: "pending" },
      },
      lastReport: mappedReport,
      lastFailure: null,
    });
    expect(mapReport).toHaveBeenCalledWith(row);
  });

  it("rejects malformed persisted domain state", async () => {
    const reader = new PostgresPublicScanDomainReader(
      makePool(vi.fn().mockResolvedValue({ rows: [baseRow({ profile_version: "unrecognized" })] })),
      vi.fn(),
    );

    await expect(reader.read("example.net", null, null)).rejects.toThrow("invalid_public_report_row");
  });

  it("returns a safe terminal failure from the persisted failure columns", async () => {
    const reader = new PostgresPublicScanDomainReader(
      makePool(vi.fn().mockResolvedValue({ rows: [baseRow({
        last_failure_code: "broker_failed",
        last_failure_at: new Date("2026-11-30T10:00:00.000Z"),
      })] })),
      vi.fn(),
    );

    await expect(reader.read("example.net", null, null)).resolves.toMatchObject({
      lastFailure: {
        code: "broker_failed",
        failedAt: new Date("2026-11-30T10:00:00.000Z"),
      },
    });
  });

  it("propagates SQL errors to the caller", async () => {
    const reader = new PostgresPublicScanDomainReader(
      makePool(vi.fn().mockRejectedValue(new Error("database unavailable"))),
      vi.fn(),
    );

    await expect(reader.read("example.net", null, null)).rejects.toThrow("database unavailable");
  });
});

function makePool(query: ReturnType<typeof vi.fn>): Pool {
  return { query } as unknown as Pool;
}

function baseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hostname: "example.net",
    enrollment: "on_demand",
    profile_version: "domain-v5",
    opted_out_at: null,
    active_job_id: null,
    active_progress: null,
    last_failure_code: null,
    last_failure_diagnostic: null,
    last_failure_at: null,
    report_id: null,
    ...overrides,
  };
}
