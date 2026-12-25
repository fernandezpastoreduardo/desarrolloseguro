import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { publicAuditV2PersistenceFixture } from "./public-audit-v2-persistence-fixture.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

// Spec: public-audit-v2-admission.md (migración 103): cupo de altas que solo cuenta dominios con informe o recientes;
// la cola llena no da de alta el dominio; la puerta de 10 minutos sigue activa en la misma función.
describePostgres.sequential("public audit admission hardening PostgreSQL (migración 103)", () => {
  let admin: Pool;
  const prefix = `hardening-${randomUUID().slice(0, 8)}`;

  beforeAll(() => { admin = new Pool({ connectionString: runtimeUrl(), max: 1 }); });
  afterAll(async () => {
    await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname LIKE $1 AND report_id IS NULL", [`${prefix}%`]);
    await admin.query(
      `DELETE FROM public.ds_domains d WHERE hostname LIKE $1
         AND NOT EXISTS (SELECT 1 FROM public.ds_public_audit_reports r WHERE r.hostname = d.hostname)`,
      [`${prefix}%`],
    );
    await admin.end();
  });

  const count = async (): Promise<number> => (await admin.query<{ n: number }>("SELECT public.ds_on_demand_enrolled_count() AS n")).rows[0]!.n;
  const enqueue = async (hostname: string) =>
    (await admin.query<{ outcome: string; job_id: string | null }>(
      "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", [hostname, `https://${hostname}/`],
    )).rows[0]!;
  const domainExists = async (hostname: string): Promise<boolean> =>
    (await admin.query("SELECT 1 FROM public.ds_domains WHERE hostname = $1", [hostname])).rowCount === 1;

  it("counts recent domains and domains with a report, not old domains without one", async () => {
    const base = await count();
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version, created_at) VALUES
         ($1, 'on_demand', 'domain-v5', now() - interval '3 days'),
         ($2, 'on_demand', 'domain-v5', now()),
         ($3, 'on_demand', 'domain-v5', now() - interval '3 days')`,
      [`${prefix}-stale.example.org`, `${prefix}-fresh.example.org`, `${prefix}-reported.example.org`],
    );
    expect(await count()).toBe(base + 1);
    const reportId = randomUUID();
    const fixture = publicAuditV2PersistenceFixture({ reportId, runId: randomUUID(), hostname: `${prefix}-reported.example.org` });
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports (id, hostname, profile_version, status, completed_at, score_value, report_json, run_json, capture_facts_json)
       VALUES ($1, $2, 'public-audit-v1', 'complete', $3, $4, $5, $6, $7)`,
      [reportId, `${prefix}-reported.example.org`, fixture.report.completedAt, (fixture.report.score as { value: number | null }).value, fixture.report, fixture.run, fixture.captureFacts],
    );
    expect(await count()).toBe(base + 2);
  });

  it("an exhausted enrollment quota refuses a new domain, and old unreported domains free it", async () => {
    // Todo dentro de una transacción que se deshace: se vacía la cola ajena solo ahí, para aislar la regla del cupo.
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM public.ds_public_audit_jobs WHERE state = 'queued'");
      const base = (await client.query<{ n: number }>("SELECT public.ds_on_demand_enrolled_count() AS n")).rows[0]!.n;
      await client.query(
        `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
         SELECT $1 || '-f' || g || '.example.org', 'on_demand', 'domain-v5' FROM generate_series(1, $2::integer) AS g`,
        [prefix, Math.max(0, 1000 - base)],
      );
      const refused = `${prefix}-new.example.org`;
      const call = async (hostname: string) =>
        (await client.query<{ outcome: string; job_id: string | null }>("SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", [hostname, `https://${hostname}/`])).rows[0]!;
      expect(await call(refused)).toEqual({ outcome: "capacity_reached", job_id: null });
      expect((await client.query("SELECT 1 FROM public.ds_domains WHERE hostname = $1", [refused])).rowCount).toBe(0);
      await client.query("UPDATE public.ds_domains SET created_at = now() - interval '2 days' WHERE hostname LIKE $1", [`${prefix}-f%`]);
      expect((await call(refused)).outcome).toBe("queued");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("a full queue does not enrol the rejected domain", async () => {
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       SELECT $1 || '-q' || g || '.example.org', 'on_demand', 'domain-v5' FROM generate_series(1, 10) AS g`,
      [prefix],
    );
    await admin.query(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
       SELECT $1 || '-q' || g || '.example.org', 'https://' || $1 || '-q' || g || '.example.org/' FROM generate_series(1, 10) AS g
       ON CONFLICT DO NOTHING`,
      [prefix],
    );
    const queued = (await admin.query<{ n: number }>("SELECT count(*)::integer AS n FROM public.ds_public_audit_jobs WHERE state = 'queued'")).rows[0]!.n;
    expect(queued).toBeGreaterThanOrEqual(10);
    const rejected = `${prefix}-late.example.org`;
    expect(await enqueue(rejected)).toEqual({ outcome: "capacity_reached", job_id: null });
    expect(await domainExists(rejected)).toBe(false);
  });
});
