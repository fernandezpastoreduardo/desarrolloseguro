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
    expect(p.query).not.toHaveBeenCalled();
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
      progress: { stage: "capture", code: "started" }, errorCode: null, reportId: null,
    });
  });

  it("returns null when the function returns no row", async () => {
    await expect(new PostgresPublicAuditV2JobReader(pool([]) as never).readJob("example.org", JOB)).resolves.toBeNull();
  });

  it("forwards the last phase of a failed job", async () => {
    const failed = { ...row, state: "failed", finished_at: new Date("2026-12-15T10:01:00Z"), public_error_code: "capture_failed" };
    const result = await new PostgresPublicAuditV2JobReader(pool([failed]) as never).readJob("example.org", JOB);
    expect(result).toMatchObject({ progress: { stage: "capture", code: "started" } });
  });

  it.each(["queued", "complete", "incomplete"])("does not forward progress for a %s job", async (state) => {
    const result = await new PostgresPublicAuditV2JobReader(pool([{ ...row, state }]) as never).readJob("example.org", JOB);
    expect(result).toMatchObject({ progress: null });
  });
});
