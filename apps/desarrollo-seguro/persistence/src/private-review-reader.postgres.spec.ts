import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { PostgresPrivateReviewReader } from "./private-review-reader.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;

function runtimeUrl(user?: string, password?: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  if (user && password) {
    url.username = user;
    url.password = password;
  }
  return url.toString();
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md (fuente). Datos sintéticos;
// todo se deshace con ROLLBACK porque las ejecuciones son inmutables.
describePostgres("lectura de la última proyección de grumphya.com con el rol de la API", () => {
  let admin: Pool;
  let api: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    api = new Pool({ connectionString: runtimeUrl("ds_api", "desarrollo-seguro-api-test-only"), max: 1 });
  });

  afterAll(async () => {
    await api.end();
    await admin.end();
  });

  it("el rol de la API puede ejecutar la consulta", async () => {
    await expect(new PostgresPrivateReviewReader(api).readLatestSummary()).resolves.toBeDefined();
  });

  it("toma la última ejecución y nunca recupera la proyección de una anterior", async () => {
    const client = await admin.connect();
    const reader = new PostgresPrivateReviewReader(client);
    async function seedRun(completedAt: string, marker: string | null): Promise<void> {
      const id = randomUUID();
      const jobId = randomUUID();
      await client.query(
        `INSERT INTO public.ds_scan_jobs(id, hostname, profile_version, trigger, state, finished_at)
         VALUES ($1, 'grumphya.com', 'domain-v5', 'requested', 'completed', $2)`,
        [jobId, completedAt],
      );
      await client.query(
        `INSERT INTO public.ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
           started_at, completed_at, expires_at, verdict, scope_json)
         VALUES ($1, $2, 'grumphya.com', 'domain-v5', 'synthetic', 'same_vps', 'requested',
           $3, $3, $3::timestamptz + interval '60 minutes', 'inconclusive', '["/"]'::jsonb)`,
        [id, jobId, completedAt],
      );
      if (marker === null) return;
      await client.query(
        "INSERT INTO public.ds_scan_internal_audit_public_summaries(run_id, summary_json) VALUES ($1, $2::jsonb)",
        [id, JSON.stringify({
          policyVersion: "internal-audit-public-v1",
          status: "review",
          observedAt: null,
          marker,
          criteria: Array.from({ length: 14 }, () => ({})),
        })],
      );
    }
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
         VALUES ('grumphya.com', 'on_demand', 'domain-v5') ON CONFLICT (hostname) DO UPDATE SET opted_out_at = NULL`,
      );
      await seedRun("2099-01-01T00:00:00.000Z", "anterior");
      await seedRun("2099-01-02T00:00:00.000Z", "ultima");
      await expect(reader.readLatestSummary()).resolves.toMatchObject({ marker: "ultima" });

      await seedRun("2099-01-03T00:00:00.000Z", null);
      await expect(reader.readLatestSummary()).resolves.toBeNull();

      await seedRun("2099-01-04T00:00:00.000Z", "baja");
      await client.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = 'grumphya.com'");
      await expect(reader.readLatestSummary()).resolves.toBeNull();
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });
});
