import { describe, expect, it, vi } from "vitest";
import { PostgresPublicAuditV2JobReader, PostgresPublicAuditV2RequestQueue } from "./public-audit-v2-postgres-admission.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const pool = (rows: unknown[]) => ({ query: vi.fn().mockResolvedValue({ rows }) });

describe("PostgresPublicAuditV2RequestQueue", () => {
  it("calls only the admission function with bound parameters", async () => {
    const p = pool([{ outcome: "queued", job_id: JOB }]);
    await expect(new PostgresPublicAuditV2RequestQueue(p as never).enqueue("example.org", "https://example.org/"))
      .resolves.toEqual({ outcome: "queued", jobId: JOB });
    expect(p.query).toHaveBeenCalledWith("SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", ["example.org", "https://example.org/"]);
  });

  it("rejects a non-canonical hostname before calling the admission function", async () => {
    const p = pool([{ outcome: "queued", job_id: JOB }]);
    await expect(new PostgresPublicAuditV2RequestQueue(p as never).enqueue("Example.org", "https://example.org/"))
      .rejects.toMatchObject({ name: "ScanHostnameError", code: "scan_hostname_not_canonical" });
    await expect(new PostgresPublicAuditV2RequestQueue(p as never).enqueue("example.org.", "https://example.org/"))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(new PostgresPublicAuditV2RequestQueue(p as never).enqueue("ex%41mple.org", "https://example.org/"))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    expect(p.query).not.toHaveBeenCalled();
  });

  it("returns the recent report job (complete or incomplete) instead of a new one (FLW2-T6)", async () => {
    for (const state of ["complete", "incomplete"]) {
      await expect(new PostgresPublicAuditV2RequestQueue(pool([{ outcome: state, job_id: JOB }]) as never).enqueue("example.org", "https://example.org/"))
        .resolves.toEqual({ outcome: state, jobId: JOB });
    }
  });

  it("passes capacity through and rejects malformed responses", async () => {
    await expect(new PostgresPublicAuditV2RequestQueue(pool([{ outcome: "capacity_reached", job_id: null }]) as never).enqueue("a.org", "https://a.org/"))
      .resolves.toEqual({ outcome: "capacity_reached" });
    for (const rows of [[], [{ outcome: "other", job_id: JOB }], [{ outcome: "queued", job_id: "x" }], [{ outcome: "capacity_reached", job_id: JOB }]]) {
      await expect(new PostgresPublicAuditV2RequestQueue(pool(rows) as never).enqueue("a.org", "https://a.org/")).rejects.toThrow("public_audit_v2_admission_response_invalid");
    }
  });
});

describe("PostgresPublicAuditV2JobReader", () => {
  const row = {
    job_id: JOB, hostname: "example.org", profile_version: "public-audit-v1", state: "running",
    queued_at: new Date("2026-12-15T10:00:00Z"), started_at: new Date("2026-12-15T10:00:05Z"), finished_at: null,
    public_error_code: null, progress_json: { stage: "capture", code: "started" }, report_id: null,
  };

  it("maps a row to the closed snapshot input with ISO timestamps", async () => {
    const result = await new PostgresPublicAuditV2JobReader(pool([row]) as never).readJob("example.org", JOB);
    expect(result).toEqual({
      jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "running",
      queuedAt: "2026-12-15T10:00:00.000Z", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: null,
      progress: { stage: "capture", code: "started" }, errorCode: null, failureCategory: null, failureStage: null, reportId: null,
    });
  });

  it("reads the failure category and the failure stage only for failed jobs, through their own closed functions", async () => {
    const failedRow = { ...row, state: "failed", started_at: new Date("2026-12-15T10:00:05Z"), finished_at: new Date("2026-12-15T10:01:00Z"), public_error_code: "capture_failed", progress_json: null };
    const p = { query: vi.fn()
      .mockResolvedValueOnce({ rows: [failedRow] })
      .mockResolvedValueOnce({ rows: [{ failure_category: "timeout_global" }] })
      .mockResolvedValueOnce({ rows: [{ failure_stage: "consent" }] }) };
    const result = await new PostgresPublicAuditV2JobReader(p as never).readJob("example.org", JOB);
    expect(result).toMatchObject({ state: "failed", errorCode: "capture_failed", failureCategory: "timeout_global", failureStage: "consent" });
    expect(p.query).toHaveBeenLastCalledWith("SELECT public.ds_read_public_audit_failure_stage($1, $2::uuid) AS failure_stage", ["example.org", JOB]);
  });

  it("does not read the failure stage of a running job", async () => {
    const p = { query: vi.fn().mockResolvedValueOnce({ rows: [row] }) };
    await expect(new PostgresPublicAuditV2JobReader(p as never).readJob("example.org", JOB)).resolves.toMatchObject({ failureStage: null });
    expect(p.query).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed job from before the category as null and rejects a malformed category response", async () => {
    const failedRow = { ...row, state: "failed", finished_at: new Date("2026-12-15T10:01:00Z"), public_error_code: "capture_failed", progress_json: null };
    const old = { query: vi.fn()
      .mockResolvedValueOnce({ rows: [failedRow] })
      .mockResolvedValueOnce({ rows: [{ failure_category: null }] })
      .mockResolvedValueOnce({ rows: [{ failure_stage: null }] }) };
    await expect(new PostgresPublicAuditV2JobReader(old as never).readJob("example.org", JOB)).resolves.toMatchObject({ failureCategory: null, failureStage: null });
    const broken = { query: vi.fn().mockResolvedValueOnce({ rows: [failedRow] }).mockResolvedValueOnce({ rows: [] }) };
    await expect(new PostgresPublicAuditV2JobReader(broken as never).readJob("example.org", JOB)).rejects.toThrow("public_audit_v2_failure_category_response_invalid");
  });

  it("returns null when the function returns no row", async () => {
    await expect(new PostgresPublicAuditV2JobReader(pool([]) as never).readJob("example.org", JOB)).resolves.toBeNull();
  });

  it("adds queueAhead only for queued jobs, and omits it when the job left the queue meanwhile", async () => {
    const queued = { ...row, state: "queued", started_at: null, progress_json: null };
    const calls: string[] = [];
    const reader = (ahead: unknown) => new PostgresPublicAuditV2JobReader({
      query: async (sql: string) => { calls.push(sql); return { rows: sql.includes("queue_ahead") ? [{ queue_ahead: ahead }] : [queued] }; },
    } as never);
    await expect(reader(2).readJob("example.org", JOB)).resolves.toMatchObject({ state: "queued", queueAhead: 2 });
    await expect(reader(null).readJob("example.org", JOB)).resolves.not.toHaveProperty("queueAhead");
    calls.length = 0;
    await expect(new PostgresPublicAuditV2JobReader(pool([row]) as never).readJob("example.org", JOB)).resolves.not.toHaveProperty("queueAhead");
  });

  it("does not forward progress for non-running jobs", async () => {
    const result = await new PostgresPublicAuditV2JobReader(pool([{ ...row, state: "queued", started_at: null }]) as never).readJob("example.org", JOB);
    expect(result).toMatchObject({ progress: null });
  });
});
