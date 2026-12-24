import { describe, expect, it, vi } from "vitest";
import { PostgresPublicAuditJobStore } from "./public-audit-job-store.js";

const JOB_ID = "123e4567-e89b-42d3-a456-426614174200";
const LEASE_TOKEN = "123e4567-e89b-42d3-a456-426614174201";
const HOSTNAME = "audit.example.org";
const TARGET_URL = "https://audit.example.org/privacy";

function poolReturning(rows: Record<string, unknown>[]) {
  return { query: vi.fn().mockResolvedValue({ rows }) };
}

describe("PostgresPublicAuditJobStore", () => {
  it("claims only bounded V2 profile jobs and validates the target", async () => {
    const pool = poolReturning([{
      job_id: JOB_ID,
      hostname: HOSTNAME,
      profile_version: "public-audit-v1",
      target_url: TARGET_URL,
      lease_token: LEASE_TOKEN,
    }]);
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.claimNext(30_000)).resolves.toEqual({
      jobId: JOB_ID, hostname: HOSTNAME, profileVersion: "public-audit-v1",
      targetUrl: TARGET_URL, leaseToken: LEASE_TOKEN,
    });
    expect(pool.query).toHaveBeenCalledWith(
      "SELECT * FROM public.ds_claim_next_public_audit($1)", [30_000],
    );
    await expect(store.claimNext(29_999)).rejects.toThrow("invalid_public_audit_lease_duration");
    expect(pool.query).toHaveBeenCalledOnce();
  });

  it.each([
    ["audit.example.org", "https://audit.example.org/privacy"],
    ["xn--bcher-kva.de", "https://xn--bcher-kva.de/"],
    [`${"a".repeat(63)}.example.org`, `https://${"a".repeat(63)}.example.org/`],
  ])("keeps claiming already stored valid hostname %s", async (hostname, targetUrl) => {
    const pool = poolReturning([{
      job_id: JOB_ID, hostname, profile_version: "public-audit-v1", target_url: targetUrl, lease_token: LEASE_TOKEN,
    }]);
    const store = new PostgresPublicAuditJobStore(pool);
    await expect(store.claimNext(30_000)).resolves.toMatchObject({ hostname, targetUrl });
  });

  it.each([
    ["ex%41mple.org", "https://example.org/"],
    ["example%2Eorg", "https://example.org/"],
    ["example.org", "https://ex%41mple.org/"],
    // H6: un hostname guardado con sufijo reservado no se devuelve como trabajo (histórico: el código de la API
    // antes ya lo rechazaba; la cola solo filtra por el patrón del SQL). Se mantiene el código de la capa de persistencia.
    ["printer.local", "https://printer.local/"],
    ["x.test", "https://x.test/"],
  ])("rejects a stored percent-encoded or reserved hostname or target %s before returning a job", async (hostname, targetUrl) => {
    const pool = poolReturning([{
      job_id: JOB_ID, hostname, profile_version: "public-audit-v1", target_url: targetUrl, lease_token: LEASE_TOKEN,
    }]);
    const store = new PostgresPublicAuditJobStore(pool);
    await expect(store.claimNext(30_000)).rejects.toThrow("public_audit_claim_response_invalid");
  });

  it("renews, updates allowlisted progress, recovers bounded jobs and fails through dedicated SQL", async () => {
    const pool = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [{ ds_renew_public_audit_lease: true }] })
        .mockResolvedValueOnce({ rows: [{ ds_update_public_audit_progress: true }] })
        .mockResolvedValueOnce({ rows: [{ ds_recover_expired_public_audits: 1 }] })
        .mockResolvedValueOnce({ rows: [{ ds_fail_public_audit_with_category: true }] }),
    };
    const store = new PostgresPublicAuditJobStore(pool);

    await expect(store.renewLease(JOB_ID, LEASE_TOKEN, 60_000)).resolves.toBe(true);
    await expect(store.updateProgress(JOB_ID, LEASE_TOKEN, { stage: "capture", code: "completed" })).resolves.toBe(true);
    await expect(store.recoverExpired(5)).resolves.toBe(1);
    await expect(store.fail(JOB_ID, LEASE_TOKEN, "capture_failed", "internal_failure")).resolves.toBe(true);
    expect(pool.query.mock.calls).toEqual([
      ["SELECT public.ds_renew_public_audit_lease($1, $2, $3)", [JOB_ID, LEASE_TOKEN, 60_000]],
      ["SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)", [JOB_ID, LEASE_TOKEN, '{"stage":"capture","code":"completed"}']],
      ["SELECT public.ds_recover_expired_public_audits($1)", [5]],
      ["SELECT public.ds_fail_public_audit_with_category($1, $2, $3, $4)", [JOB_ID, LEASE_TOKEN, "capture_failed", "internal_failure"]],
    ]);
    expect(pool.query.mock.calls.join(" ")).not.toContain("ds_finish_public_audit");
  });

  it("rejects a failure category outside the closed vocabulary before any database call", async () => {
    const pool = { query: vi.fn() };
    const store = new PostgresPublicAuditJobStore(pool);
    await expect(store.fail(JOB_ID, LEASE_TOKEN, "capture_failed", "restricted_access_maybe" as never))
      .rejects.toThrow("invalid_public_audit_failure_category");
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("rejects unsafe inputs and malformed SQL results before further database calls", async () => {
    const pool = poolReturning([{ job_id: JOB_ID, hostname: HOSTNAME, profile_version: "domain-v5", target_url: TARGET_URL, lease_token: LEASE_TOKEN }]);
    const store = new PostgresPublicAuditJobStore(pool);
    await expect(store.claimNext(30_000)).rejects.toThrow("public_audit_claim_response_invalid");

    const emptyPool = poolReturning([]);
    const empty = new PostgresPublicAuditJobStore(emptyPool);
    await expect(empty.updateProgress(JOB_ID, LEASE_TOKEN, { stage: "capture", code: "completed", extra: "secret" } as never))
      .rejects.toThrow("invalid_public_audit_progress");
    await expect(empty.recoverExpired(101)).rejects.toThrow("invalid_public_audit_recovery_limit");
    await expect(empty.fail(JOB_ID, LEASE_TOKEN, "database_error" as never, "undetermined_cause"))
      .rejects.toThrow("invalid_public_audit_failure_code");
    await expect(empty.renewLease("bad", LEASE_TOKEN, 60_000)).rejects.toThrow("invalid_public_audit_lease_identity");
    expect(pool.query).toHaveBeenCalledOnce();
    expect(emptyPool.query).not.toHaveBeenCalled();
  });
});
