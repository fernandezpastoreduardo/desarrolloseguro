import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const WORKER_PASSWORD = "desarrollo-seguro-worker-test-only";
const LEASE_MS = 30_000;

function runtimeUrl(username?: string, password?: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  if (username !== undefined) url.username = username;
  if (password !== undefined) url.password = password;
  return url.toString();
}

type Claimed = { job_id: string; lease_token: string };

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-queue-lease-postgres-tests.md
describePostgres.sequential("public audit V2 queue lease PostgreSQL behaviour", () => {
  let admin: Pool;
  let worker: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 1 });
  });

  afterAll(async () => {
    await Promise.all([admin.end(), worker.end()]);
  });

  beforeEach(async () => {
    // Isolated test database: start each case with an empty queue so claims are deterministic.
    await admin.query("DELETE FROM public.ds_public_audit_jobs");
  });

  async function enqueue(): Promise<string> {
    const hostname = `lease-${randomUUID().replaceAll("-", "")}.example.org`;
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    const queued = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
       VALUES ($1, $2) RETURNING id`,
      [hostname, `https://${hostname}/privacy`],
    );
    return queued.rows[0]!.id;
  }

  async function claim(): Promise<Claimed> {
    const result = await worker.query<Claimed>(
      "SELECT job_id, lease_token FROM public.ds_claim_next_public_audit($1)",
      [LEASE_MS],
    );
    expect(result.rows).toHaveLength(1);
    return result.rows[0]!;
  }

  async function expireLease(jobId: string): Promise<void> {
    await admin.query(
      "UPDATE public.ds_public_audit_jobs SET lease_until = clock_timestamp() - interval '1 second' WHERE id = $1",
      [jobId],
    );
  }

  async function jobRow(jobId: string) {
    const result = await admin.query<{
      state: string; attempts: number; lease_token: string | null; public_error_code: string | null;
    }>(
      "SELECT state, attempts, lease_token, public_error_code FROM public.ds_public_audit_jobs WHERE id = $1",
      [jobId],
    );
    return result.rows[0]!;
  }

  async function failureCategoryOf(jobId: string): Promise<string | null> {
    const result = await admin.query<{ failure_category: string | null }>(
      "SELECT failure_category FROM public.ds_public_audit_jobs WHERE id = $1",
      [jobId],
    );
    return result.rows[0]!.failure_category;
  }

  it("rejects renew, progress and finish from a stale lease token while the lease is live", async () => {
    const jobId = await enqueue();
    const current = await claim();
    expect(current.job_id).toBe(jobId);
    const stale = randomUUID();

    await expect(worker.query("SELECT ds_renew_public_audit_lease($1, $2, $3)", [jobId, stale, LEASE_MS]))
      .resolves.toMatchObject({ rows: [{ ds_renew_public_audit_lease: false }] });
    await expect(worker.query("SELECT ds_update_public_audit_progress($1, $2, $3::jsonb)", [
      jobId, stale, JSON.stringify({ stage: "capture", code: "started" }),
    ])).resolves.toMatchObject({ rows: [{ ds_update_public_audit_progress: false }] });
    await expect(worker.query("SELECT ds_fail_public_audit($1, $2, 'capture_failed')", [jobId, stale]))
      .resolves.toMatchObject({ rows: [{ ds_fail_public_audit: false }] });

    const row = await jobRow(jobId);
    expect(row).toMatchObject({ state: "running", lease_token: current.lease_token });
  });

  it("rejects the correct token once the lease has expired and leaves the job for recovery", async () => {
    const jobId = await enqueue();
    const current = await claim();
    await expireLease(jobId);

    await expect(worker.query("SELECT ds_renew_public_audit_lease($1, $2, $3)", [jobId, current.lease_token, LEASE_MS]))
      .resolves.toMatchObject({ rows: [{ ds_renew_public_audit_lease: false }] });
    await expect(worker.query("SELECT ds_update_public_audit_progress($1, $2, $3::jsonb)", [
      jobId, current.lease_token, JSON.stringify({ stage: "capture", code: "started" }),
    ])).resolves.toMatchObject({ rows: [{ ds_update_public_audit_progress: false }] });
    await expect(worker.query("SELECT ds_fail_public_audit($1, $2, 'capture_failed')", [jobId, current.lease_token]))
      .resolves.toMatchObject({ rows: [{ ds_fail_public_audit: false }] });

    expect(await jobRow(jobId)).toMatchObject({ state: "running", lease_token: current.lease_token });
  });

  it("requeues an expired lease once, invalidates the old token and lets a new claim take over", async () => {
    const jobId = await enqueue();
    const first = await claim();
    await expireLease(jobId);

    const recovered = await worker.query<{ ds_recover_expired_public_audits: number }>(
      "SELECT ds_recover_expired_public_audits($1)",
      [10],
    );
    expect(recovered.rows[0]?.ds_recover_expired_public_audits).toBe(1);
    expect(await jobRow(jobId)).toMatchObject({ state: "queued", attempts: 1, lease_token: null });

    const repeat = await worker.query<{ ds_recover_expired_public_audits: number }>(
      "SELECT ds_recover_expired_public_audits($1)",
      [10],
    );
    expect(repeat.rows[0]?.ds_recover_expired_public_audits).toBe(0);

    const second = await claim();
    expect(second.job_id).toBe(jobId);
    expect(second.lease_token).not.toBe(first.lease_token);
    expect(await jobRow(jobId)).toMatchObject({ state: "running", attempts: 2 });

    await expect(worker.query("SELECT ds_renew_public_audit_lease($1, $2, $3)", [jobId, first.lease_token, LEASE_MS]))
      .resolves.toMatchObject({ rows: [{ ds_renew_public_audit_lease: false }] });
  });

  /** Simula el paso del tiempo: atrasa todas las marcas de tiempo del trabajo. */
  async function letTimePass(jobId: string, seconds: number): Promise<void> {
    const columns = await admin.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ds_public_audit_jobs' AND data_type = 'timestamp with time zone'`,
    );
    const shift = columns.rows.map(({ column_name }) => `${column_name} = ${column_name} - $2 * interval '1 second'`);
    await admin.query(`UPDATE public.ds_public_audit_jobs SET ${shift.join(", ")} WHERE id = $1`, [jobId, seconds]);
  }

  // Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-stalled-job.md, sección 3.
  it("retries a job whose worker was deployed or died in the middle of a long stage", async () => {
    const jobId = await enqueue();
    const current = await claim();
    await worker.query("SELECT ds_update_public_audit_progress($1, $2, $3::jsonb)",
      [jobId, current.lease_token, JSON.stringify({ stage: "consent", code: "started" })]);
    await letTimePass(jobId, 600);
    await expireLease(jobId);

    await worker.query("SELECT ds_recover_expired_public_audits($1)", [10]);

    expect(await jobRow(jobId)).toMatchObject({ state: "queued", attempts: 1, public_error_code: null });
    expect((await claim()).job_id).toBe(jobId);
  });

  it("fails an expired job with lease_expired after the third attempt and never claims it again", async () => {
    const jobId = await enqueue();
    await claim();
    await admin.query("UPDATE public.ds_public_audit_jobs SET attempts = 3 WHERE id = $1", [jobId]);
    await expireLease(jobId);

    const recovered = await worker.query<{ ds_recover_expired_public_audits: number }>(
      "SELECT ds_recover_expired_public_audits($1)",
      [10],
    );
    expect(recovered.rows[0]?.ds_recover_expired_public_audits).toBe(1);
    expect(await jobRow(jobId)).toMatchObject({
      state: "failed", attempts: 3, lease_token: null, public_error_code: "lease_expired",
    });

    const none = await worker.query("SELECT job_id FROM public.ds_claim_next_public_audit($1)", [LEASE_MS]);
    expect(none.rows).toHaveLength(0);
  });

  // Cada ruta de la base de datos que deja un trabajo en `failed` debe guardar una categoría cerrada (no nula).
  // Rutas: recuperación de lease agotado (tercer intento) y el `ds_fail_public_audit` de tres argumentos.
  // Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md (sección 5).
  it("stores a non-null closed failure category when an expired lease exhausts the retries", async () => {
    const jobId = await enqueue();
    await claim();
    await admin.query("UPDATE public.ds_public_audit_jobs SET attempts = 3 WHERE id = $1", [jobId]);
    await expireLease(jobId);
    await worker.query("SELECT ds_recover_expired_public_audits($1)", [10]);

    expect(await jobRow(jobId)).toMatchObject({ state: "failed", public_error_code: "lease_expired" });
    expect(await failureCategoryOf(jobId)).not.toBeNull();
  });

  it("stores a non-null closed failure category when the legacy three-argument fail closes a job", async () => {
    const jobId = await enqueue();
    const current = await claim();
    await expect(worker.query("SELECT ds_fail_public_audit($1, $2, 'capture_failed')", [jobId, current.lease_token]))
      .resolves.toMatchObject({ rows: [{ ds_fail_public_audit: true }] });

    expect(await jobRow(jobId)).toMatchObject({ state: "failed", public_error_code: "capture_failed" });
    expect(await failureCategoryOf(jobId)).not.toBeNull();
  });

  it("refuses to claim a queued job whose attempts already reached the retry bound", async () => {
    const jobId = await enqueue();
    await admin.query("UPDATE public.ds_public_audit_jobs SET attempts = 3 WHERE id = $1", [jobId]);
    const none = await worker.query("SELECT job_id FROM public.ds_claim_next_public_audit($1)", [LEASE_MS]);
    expect(none.rows).toHaveLength(0);
    expect(await jobRow(jobId)).toMatchObject({ state: "queued", attempts: 3 });
  });

  it.each([0, 101])("rejects recovery batch limit %s", async (limit) => {
    await expect(worker.query("SELECT ds_recover_expired_public_audits($1)", [limit]))
      .rejects.toThrow("invalid_public_audit_recovery_limit");
  });
});
