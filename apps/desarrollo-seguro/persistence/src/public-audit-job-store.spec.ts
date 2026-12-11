import { describe, expect, it, vi } from "vitest";
import { PostgresPublicAuditJobStore } from "./public-audit-job-store.js";

const HOSTNAME = "audit.example.org";
const JOB_ID = "123e4567-e89b-42d3-a456-426614174200";
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174201";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174202";
const LEASE_TOKEN = "123e4567-e89b-42d3-a456-426614174203";
const TARGET_URL = "https://audit.example.org/privacy";
const QUEUED_AT = new Date("2026-12-10T12:00:00.000Z");

function poolReturning(rows: Record<string, unknown>[]) {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

describe("PostgresPublicAuditJobStore", () => {
  it("reads a safe public snapshot through the hostname-scoped function", async () => {
    const pool = poolReturning([{
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "public-audit-v1",
      state: "running",
      queued_at: QUEUED_AT,
      started_at: QUEUED_AT,
      finished_at: null,
      public_error_code: null,
      progress_json: { stage: "consent", code: "partial" },
      report_id: null,
    }]);
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.readJob(HOSTNAME, JOB_ID)).resolves.toEqual({
      jobId: JOB_ID,
      hostname: HOSTNAME,
      profileVersion: "public-audit-v1",
      state: "running",
      queuedAt: "2026-12-10T12:00:00.000Z",
      startedAt: "2026-12-10T12:00:00.000Z",
      finishedAt: null,
      errorCode: null,
      progress: { stage: "consent", code: "partial" },
      reportId: null,
    });
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_read_public_audit_job($1, $2::uuid)",
      [HOSTNAME, JOB_ID],
    );

    const missing = new PostgresPublicAuditJobStore(poolReturning([]));
    await expect(missing.readJob(HOSTNAME, JOB_ID)).resolves.toBeNull();
  });

  it("retains the first claim timestamp on a queued retry without progress", async () => {
    const store = new PostgresPublicAuditJobStore(poolReturning([{
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "public-audit-v1",
      state: "queued",
      queued_at: QUEUED_AT,
      started_at: QUEUED_AT,
      finished_at: null,
      public_error_code: null,
      progress_json: null,
      report_id: null,
    }]));

    await expect(store.readJob(HOSTNAME, JOB_ID)).resolves.toMatchObject({
      state: "queued",
      queuedAt: "2026-12-10T12:00:00.000Z",
      startedAt: "2026-12-10T12:00:00.000Z",
      finishedAt: null,
      progress: null,
    });
  });

  it("rejects malformed or legacy-shaped public job rows", async () => {
    const row = {
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "public-audit-v1",
      state: "queued",
      queued_at: QUEUED_AT.toISOString(),
      started_at: null,
      finished_at: null,
      public_error_code: null,
      progress_json: null,
      report_id: null,
    };
    const variants = [
      { ...row, profile_version: "domain-v5" },
      { ...row, state: "completed" },
      { ...row, queued_at: "invalid" },
      { ...row, public_error_code: "raw database error" },
      { ...row, progress_json: { stage: "capture", code: "completed", extra: "secret" } },
      { ...row, state: "complete", report_id: null },
      { ...row, state: "failed", public_error_code: null, finished_at: QUEUED_AT },
      { ...row, state: "queued", report_id: REPORT_ID },
      { ...row, state: "queued", started_at: QUEUED_AT, progress_json: { stage: "capture", code: "partial" } },
    ];
    for (const invalidRow of variants) {
      const store = new PostgresPublicAuditJobStore(poolReturning([invalidRow]));
      await expect(store.readJob(HOSTNAME, JOB_ID)).rejects.toThrow("public_audit_job_row_invalid");
    }

    const invalidInputPool = poolReturning([]);
    const invalidInputStore = new PostgresPublicAuditJobStore(invalidInputPool);
    await expect(invalidInputStore.readJob("Audit.example.org", JOB_ID)).rejects.toThrow("invalid_public_audit_hostname");
    await expect(invalidInputStore.readJob(HOSTNAME, "not-a-uuid")).rejects.toThrow("invalid_public_audit_job_id");
    expect(invalidInputPool.query).not.toHaveBeenCalled();
  });

  it("claims public jobs with bounded leases and validates the returned profile and URL", async () => {
    const pool = poolReturning([{
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "public-audit-v1",
      target_url: TARGET_URL,
      lease_token: LEASE_TOKEN,
    }]);
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.claimNext(30_000)).resolves.toEqual({
      jobId: JOB_ID,
      hostname: HOSTNAME,
      profileVersion: "public-audit-v1",
      targetUrl: TARGET_URL,
      leaseToken: LEASE_TOKEN,
    });
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_claim_next_public_audit($1)",
      [30_000],
    );
    await expect(store.claimNext(29_999)).rejects.toThrow("invalid_public_audit_lease_duration");
    await expect(store.claimNext(600_001)).rejects.toThrow("invalid_public_audit_lease_duration");
    expect(pool.query).toHaveBeenCalledOnce();

    const corrupt = new PostgresPublicAuditJobStore(poolReturning([{
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "domain-v5",
      target_url: TARGET_URL,
      lease_token: LEASE_TOKEN,
    }]));
    await expect(corrupt.claimNext(30_000)).rejects.toThrow("public_audit_claim_response_invalid");
  });

  it("renews, updates allowlisted progress, and recovers bounded batches", async () => {
    const pool = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [{ ds_renew_public_audit_lease: true }] })
        .mockResolvedValueOnce({ rows: [{ ds_update_public_audit_progress: true }] })
        .mockResolvedValueOnce({ rows: [{ ds_recover_expired_public_audits: 2 }] }),
    };
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.renewLease(JOB_ID, LEASE_TOKEN, 60_000)).resolves.toBe(true);
    await expect(store.updateProgress(JOB_ID, LEASE_TOKEN, {
      stage: "luna_analysis",
      code: "partial",
    })).resolves.toBe(true);
    await expect(store.recoverExpired(10)).resolves.toBe(2);
    expect(pool.query.mock.calls).toEqual([
      ["SELECT public.ds_renew_public_audit_lease($1, $2, $3)", [JOB_ID, LEASE_TOKEN, 60_000]],
      ["SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)", [JOB_ID, LEASE_TOKEN, JSON.stringify({ stage: "luna_analysis", code: "partial" })]],
      ["SELECT public.ds_recover_expired_public_audits($1)", [10]],
    ]);

    await expect(store.updateProgress(JOB_ID, LEASE_TOKEN, {
      stage: "luna_analysis",
      code: "partial",
      url: TARGET_URL,
    } as never)).rejects.toThrow("invalid_public_audit_progress");
    await expect(store.recoverExpired(0)).rejects.toThrow("invalid_public_audit_recovery_limit");
    await expect(store.renewLease(JOB_ID, LEASE_TOKEN, 600_001)).rejects.toThrow("invalid_public_audit_lease_duration");
    expect(pool.query).toHaveBeenCalledTimes(3);
  });

  it("finishes only valid terminal combinations through the fenced public function", async () => {
    const pool = poolReturning([{ ds_finish_public_audit: true }]);
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.finish(JOB_ID, LEASE_TOKEN, {
      state: "complete",
      errorCode: null,
      runId: RUN_ID,
      reportId: REPORT_ID,
    })).resolves.toBe(true);
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT public.ds_finish_public_audit($1, $2, $3, $4, $5, $6)",
      [JOB_ID, LEASE_TOKEN, "complete", null, RUN_ID, REPORT_ID],
    );

    for (const terminal of [
      { state: "completed", errorCode: null, runId: RUN_ID, reportId: REPORT_ID },
      { state: "failed", errorCode: null, runId: RUN_ID, reportId: null },
      { state: "failed", errorCode: "capture_failed", runId: RUN_ID, reportId: REPORT_ID },
      { state: "incomplete", errorCode: null, runId: null, reportId: REPORT_ID },
      { state: "failed", errorCode: "raw exception", runId: null, reportId: null },
    ]) {
      await expect(store.finish(JOB_ID, LEASE_TOKEN, terminal as never)).rejects.toThrow("invalid_public_audit_terminal_state");
    }
    expect(pool.query).toHaveBeenCalledOnce();
  });
});
