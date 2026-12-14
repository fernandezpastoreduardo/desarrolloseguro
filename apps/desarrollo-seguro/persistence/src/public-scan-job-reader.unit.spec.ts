import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { PostgresPublicScanJobReader } from "./public-scan-job-reader.js";
import { PostgresScanStore } from "./scan-store.js";

const JOB_ID = "0d85ba16-1bda-49e1-b337-ef437326e533";
const HOSTNAME = "example.test";
const PROGRESS = {
  policyVersion: "public-audit-progress-v1",
  aspects: { ethics: "pending", privacy: "running", security: "complete", performance: "pending" },
};

describe("PostgresPublicScanJobReader", () => {
  it("returns null when the public query finds no eligible job", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const reader = new PostgresPublicScanJobReader(makePool(query));

    await expect(reader.read(HOSTNAME, JOB_ID)).resolves.toBeNull();
    expect(query).toHaveBeenCalledWith(expect.stringContaining("jobs.trigger = 'requested'"), [JOB_ID, HOSTNAME]);
  });

  it.each(["queued", "running"] as const)("maps %s progress", async (state) => {
    const reader = readerWithRow({ job_id: JOB_ID, state, progress_json: PROGRESS, report_id: null });

    await expect(reader.read(HOSTNAME, JOB_ID)).resolves.toEqual({
      jobId: JOB_ID,
      state,
      progress: PROGRESS,
      reportId: null,
      lastFailure: null,
    });
  });

  it("maps completed jobs to their associated report", async () => {
    const reader = readerWithRow({
      job_id: JOB_ID,
      state: "completed",
      progress_json: null,
      report_id: "report-123",
    });

    await expect(reader.read(HOSTNAME, JOB_ID)).resolves.toMatchObject({
      jobId: JOB_ID,
      state: "completed",
      reportId: "report-123",
      lastFailure: null,
    });
  });

  it("maps failed jobs with the existing public failure parser", async () => {
    const failedAt = new Date("2026-11-30T10:02:00.000Z");
    const reader = readerWithRow({
      job_id: JOB_ID,
      state: "failed",
      progress_json: null,
      report_id: null,
      last_failure_code: "worker_lease_expired",
      last_failure_at: failedAt,
      last_failure_diagnostic: null,
    });

    await expect(reader.read(HOSTNAME, JOB_ID)).resolves.toMatchObject({
      state: "failed",
      lastFailure: { code: "executor_failed", failedAt, diagnostic: null },
    });
  });

  it("rejects invalid state and a failed job without a failure", async () => {
    await expect(readerWithRow({ job_id: JOB_ID, state: "unknown" }).read(HOSTNAME, JOB_ID))
      .rejects.toThrow("invalid_public_report_row");
    await expect(readerWithRow({ job_id: JOB_ID, state: "failed" }).read(HOSTNAME, JOB_ID))
      .rejects.toThrow("public_scan_job_failure_missing");
  });

  it("propagates database errors", async () => {
    const error = new Error("database unavailable");
    const reader = new PostgresPublicScanJobReader(makePool(vi.fn().mockRejectedValue(error)));

    await expect(reader.read(HOSTNAME, JOB_ID)).rejects.toBe(error);
  });

  it("keeps SQL eligibility, report association, and parameter order", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const reader = new PostgresPublicScanJobReader(makePool(query));

    await reader.read(HOSTNAME, JOB_ID);

    const [sql, parameters] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("domains.opted_out_at IS NULL");
    expect(sql).toContain("reports.job_id = jobs.id");
    expect(sql).toContain("reports.hostname = jobs.hostname");
    expect(sql).toContain("reports.profile_version = jobs.profile_version");
    expect(sql).toContain("jobs.profile_version = 'domain-v5'");
    expect(sql).toContain("jobs.trigger = 'requested'");
    expect(parameters).toEqual([JOB_ID, HOSTNAME]);
  });

  it("is delegated through the public scan-store method", async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ job_id: JOB_ID, state: "completed", progress_json: null, report_id: "report-123" }],
    });
    const store = new PostgresScanStore(makePool(query));

    await expect(store.readPublicScanJobSnapshot(HOSTNAME, JOB_ID)).resolves.toMatchObject({
      jobId: JOB_ID,
      state: "completed",
      reportId: "report-123",
    });
    expect(query).toHaveBeenCalledOnce();
  });
});

function readerWithRow(row: Record<string, unknown>): PostgresPublicScanJobReader {
  return new PostgresPublicScanJobReader(makePool(vi.fn().mockResolvedValue({ rows: [row] })));
}

function makePool(query: ReturnType<typeof vi.fn>): Pool {
  return { query, connect: vi.fn(), end: vi.fn() } as unknown as Pool;
}
