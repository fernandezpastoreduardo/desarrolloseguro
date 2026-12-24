import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const RETENTION_CUTOFF_DAYS = 90;
const MIGRATION_099 = new URL("../migrations/099_public_audit_failure_category_retention.sql", import.meta.url);

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

function cutoffDaysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1_000);
}

// La función compara el corte con now() de la base; un corte calculado en el reloj del cliente justo en la
// frontera de 90 días puede quedar por delante por unos milisegundos (sesgo de reloj). Un margen de un minuto
// mantiene el corte dentro de «anterior a 90 días» y evita esa carrera.
const PURGE_BOUNDARY_MARGIN_MS = 60_000;
function purgeCutoff(): Date {
  return new Date(cutoffDaysAgo(RETENTION_CUTOFF_DAYS).getTime() - PURGE_BOUNDARY_MARGIN_MS);
}

type JobRow = {
  id: string;
  state: string;
  finished_at: Date | null;
  public_error_code: string | null;
  failure_category: string | null;
};

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-failure-categories.md (sección 8, pruebas T7c).
// El rol ds_retention solo existe en el aprovisionamiento de producción; aquí se ejecuta la función como
// administrador de la base de pruebas, que es quien la invocaría con EXECUTE concedido.
describePostgres.sequential("public audit V2 failure category retention PostgreSQL", () => {
  let admin: Pool;
  const hostnames: string[] = [];

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    if (hostnames.length > 0) {
      await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1)", [hostnames]);
      await admin.query("DELETE FROM public.ds_domains WHERE hostname = ANY($1)", [hostnames]);
    }
    await admin.end();
  });

  async function seedJob(options: {
    state: "failed" | "complete" | "incomplete";
    finishedDaysAgo: number;
    errorCode: string | null;
    failureCategory: string | null;
  }): Promise<string> {
    const hostname = `category-retention-${randomUUID().replaceAll("-", "")}.example.org`;
    hostnames.push(hostname);
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    const inserted = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, finished_at, public_error_code, failure_category)
       VALUES ($1, $2, $3, now() - make_interval(days => $4), $5, $6) RETURNING id`,
      [hostname, `https://${hostname}/privacy`, options.state, options.finishedDaysAgo, options.errorCode, options.failureCategory],
    );
    return inserted.rows[0]!.id;
  }

  async function readJob(id: string): Promise<JobRow> {
    const result = await admin.query<JobRow>(
      "SELECT id, state, finished_at, public_error_code, failure_category FROM public.ds_public_audit_jobs WHERE id = $1",
      [id],
    );
    return result.rows[0]!;
  }

  it("clears only failed jobs whose finish is older than 90 days and keeps the rest of the row", async () => {
    const recentFailed = await seedJob({ state: "failed", finishedDaysAgo: 89, errorCode: "capture_failed", failureCategory: "network_error" });
    const expiredFailed = await seedJob({ state: "failed", finishedDaysAgo: 91, errorCode: "capture_failed", failureCategory: "timeout_global" });
    const expiredWithoutCategory = await seedJob({ state: "failed", finishedDaysAgo: 120, errorCode: "lease_expired", failureCategory: null });
    const expiredIncomplete = await seedJob({ state: "incomplete", finishedDaysAgo: 91, errorCode: null, failureCategory: null });
    const expiredComplete = await seedJob({ state: "complete", finishedDaysAgo: 91, errorCode: null, failureCategory: null });
    const before = await readJob(expiredFailed);

    const result = await admin.query<{ cleared: number }>(
      "SELECT public.ds_purge_failed_job_categories($1) AS cleared",
      [purgeCutoff()],
    );
    expect(result.rows[0]?.cleared).toBeGreaterThanOrEqual(1);

    const after = await readJob(expiredFailed);
    expect(after.failure_category).toBeNull();
    expect(after).toEqual({ ...before, failure_category: null });
    expect((await readJob(recentFailed)).failure_category).toBe("network_error");
    expect((await readJob(expiredWithoutCategory)).failure_category).toBeNull();
    expect((await readJob(expiredIncomplete)).state).toBe("incomplete");
    expect((await readJob(expiredComplete)).state).toBe("complete");
  });

  it("is idempotent: a second run over the same window clears nothing", async () => {
    const cutoff = purgeCutoff();
    await admin.query("SELECT public.ds_purge_failed_job_categories($1)", [cutoff]);
    const second = await admin.query<{ cleared: number }>(
      "SELECT public.ds_purge_failed_job_categories($1) AS cleared",
      [cutoff],
    );
    expect(second.rows[0]?.cleared).toBe(0);
  });

  it("rejects a cutoff more recent than the 90-day window", async () => {
    await expect(
      admin.query("SELECT public.ds_purge_failed_job_categories($1)", [cutoffDaysAgo(89)]),
    ).rejects.toThrow("public_failure_category_retention_window_not_reached");
  });

  it("applies migration 099 twice without error", async () => {
    const sql = readFileSync(MIGRATION_099, "utf8");
    await admin.query(sql);
    await admin.query(sql);
    const functions = await admin.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM pg_proc WHERE proname = 'ds_purge_failed_job_categories'",
    );
    expect(functions.rows[0]?.count).toBe("1");
  });
});
