import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const SUPPRESSIONS_LIB = fileURLToPath(new URL("../../../../scripts/ops/lib-suppressions.sh", import.meta.url));

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

/** El SQL que db-backup-restore.sh reaplica por cada entrada del registro. */
function suppressionSql(type: string, id: string): string {
  return execFileSync("bash", ["-c", '. "$1"; ops_suppression_sql "$2" "$3"', "suppression", SUPPRESSIONS_LIB, type, id], {
    encoding: "utf8",
  });
}

// Spec: agentic-guidelines/desarrollo-seguro/ops-backup-cifrado.md (6, supresiones tras restaurar).
// Como en producción: aplica un superusuario que no es el dueño de las tablas, en una sola transacción.
describePostgres.sequential("suppressions reapplied after a restore PostgreSQL (migraciones 106-110)", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

  /** Todo ocurre en una transacción que se deshace: no quedan filas inmutables en la base compartida. */
  async function rolledBack(work: (client: PoolClient) => Promise<void>): Promise<void> {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await work(client);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  }

  async function seedReport(client: PoolClient, completedDaysAgo: number): Promise<string> {
    const id = randomUUID();
    const hostname = `suppression-${id.replaceAll("-", "")}.example.org`;
    await client.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1')`,
      [hostname],
    );
    await client.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
       VALUES ($1::uuid, $2, 'complete', now() - make_interval(days => $3),
         jsonb_build_object(
           'runId', md5($1::uuid::text)::uuid::text, 'policyVersion', 'public-audit-published-report-v2',
           'summaryCode', 'audit_complete', 'coverage', jsonb_build_object('essentialObservationStatus', 'complete'),
           'findings', '[]'::jsonb, 'evidence', '[]'::jsonb, 'score', jsonb_build_object('state', 'scored', 'value', null),
           'reportId', $1::uuid::text, 'hostname', $2::text, 'profileVersion', 'public-audit-v1', 'status', 'complete',
           'completedAt', to_jsonb(now() - make_interval(days => $3))),
         jsonb_build_object('policyVersion', 'public-audit-run-v2', 'runId', md5($1::uuid::text)::uuid::text, 'hostname', $2::text),
         jsonb_build_object('contractVersion', 2, 'runId', md5($1::uuid::text)::uuid::text, 'requestedHostname', $2::text))`,
      [id, hostname, completedDaysAgo],
    );
    return id;
  }

  async function count(client: PoolClient, table: string, column: string, value: string): Promise<number> {
    const result = await client.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM ${table} WHERE ${column} = $1`,
      [value],
    );
    return result.rows[0]!.count;
  }

  async function publicSummaries(client: PoolClient, id: string): Promise<number> {
    const result = await client.query("SELECT 1 FROM public.ds_read_public_audit_report_summary($1::uuid)", [id]);
    return result.rows.length;
  }

  it("does not let a suppressed report come back as its stored summary", async () => {
    await rolledBack(async (client) => {
      const suppressed = await seedReport(client, 100);
      const kept = await seedReport(client, 100);
      await client.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");
      expect(await publicSummaries(client, suppressed)).toBe(1);

      await client.query(suppressionSql("public_report_deleted", suppressed));
      await client.query(suppressionSql("public_report_deleted", suppressed));

      expect(await publicSummaries(client, suppressed)).toBe(0);
      expect(await count(client, "public.ds_public_audit_report_summaries", "report_id", suppressed)).toBe(0);
      expect(await publicSummaries(client, kept)).toBe(1);
      const role = await client.query<{ same: boolean }>("SELECT current_user = session_user AS same");
      expect(role.rows[0]!.same).toBe(true);
    });
  });

  it("removes a report that still has its detail, also when the evidence registry names it", async () => {
    await rolledBack(async (client) => {
      const id = await seedReport(client, 100);
      await client.query(
        `INSERT INTO public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
         VALUES ($1, $2, $3, 'published')`,
        [randomUUID(), randomUUID(), id],
      );

      await client.query(suppressionSql("public_report_deleted", id));

      expect(await count(client, "public.ds_public_audit_reports", "id", id)).toBe(0);
      expect(await publicSummaries(client, id)).toBe(0);
    });
  });

  it("applies to a copy older than migration 107, which has no summaries table", async () => {
    await rolledBack(async (client) => {
      const id = await seedReport(client, 10);
      await client.query("DROP TABLE public.ds_public_audit_report_summaries CASCADE");

      await client.query(suppressionSql("public_report_deleted", id));

      expect(await count(client, "public.ds_public_audit_reports", "id", id)).toBe(0);
    });
  });
});
