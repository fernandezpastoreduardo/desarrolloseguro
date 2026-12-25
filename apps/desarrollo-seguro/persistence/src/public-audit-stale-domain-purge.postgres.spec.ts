import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN]) ? describe : describe.skip;

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

// Spec: public-audit-v2-admission.md (migración 104): purga por lotes de dominios on_demand sin nada a los 30 días.
describePostgres.sequential("public audit stale domain purge PostgreSQL (migración 104)", () => {
  let admin: Pool;
  const prefix = `stale-${randomUUID().slice(0, 8)}`;
  const cutoff = () => new Date(Date.now() - 31 * 86_400_000);

  beforeAll(() => { admin = new Pool({ connectionString: runtimeUrl(), max: 1 }); });
  afterAll(async () => {
    await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname LIKE $1", [`${prefix}%`]);
    await admin.query("DELETE FROM public.ds_domains WHERE hostname LIKE $1", [`${prefix}%`]);
    await admin.end();
  });

  async function domain(name: string, ageDays: number, extra: { optedOut?: boolean; enrollment?: string } = {}): Promise<string> {
    const hostname = `${prefix}-${name}.example.org`;
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version, created_at, opted_out_at)
       VALUES ($1, $2, 'domain-v5', now() - make_interval(days => $3), CASE WHEN $4 THEN now() END)`,
      [hostname, extra.enrollment ?? "on_demand", ageDays, extra.optedOut ?? false],
    );
    return hostname;
  }
  const exists = async (hostname: string): Promise<boolean> =>
    (await admin.query("SELECT 1 FROM public.ds_domains WHERE hostname = $1", [hostname])).rowCount === 1;
  const purge = async (batch = 5000): Promise<number> =>
    (await admin.query<{ n: number }>("SELECT public.ds_purge_stale_domains($1, $2) AS n", [cutoff(), batch])).rows[0]!.n;

  it("deletes old on_demand domains with nothing attached, and keeps the rest", async () => {
    const stale = await domain("stale", 40);
    const recent = await domain("recent", 5);
    const optedOut = await domain("optedout", 40, { optedOut: true });
    const monitored = await domain("monitored", 40, { enrollment: "monitored" });
    const withJob = await domain("withjob", 40);
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)", [withJob, `https://${withJob}/`]);
    await admin.query("UPDATE public.ds_public_audit_jobs SET state = 'failed', public_error_code = 'capture_failed', finished_at = now() WHERE hostname = $1", [withJob]);

    await purge();

    expect(await exists(stale)).toBe(false);
    for (const kept of [recent, optedOut, monitored, withJob]) expect(await exists(kept)).toBe(true);
  });

  it("works in batches", async () => {
    for (let i = 0; i < 5; i += 1) await domain(`batch${i}`, 45);
    expect(await purge(2)).toBe(2);
    expect(await purge(2)).toBe(2);
    expect(await purge(2)).toBe(1);
    expect(await purge(2)).toBe(0);
  });

  it("refuses a cutoff more recent than 30 days and an invalid batch size", async () => {
    await expect(admin.query("SELECT public.ds_purge_stale_domains($1, 10)", [new Date(Date.now() - 29 * 86_400_000)]))
      .rejects.toThrow("stale_domain_retention_window_not_reached");
    await expect(admin.query("SELECT public.ds_purge_stale_domains($1, 0)", [cutoff()])).rejects.toThrow("stale_domain_batch_invalid");
  });
});
