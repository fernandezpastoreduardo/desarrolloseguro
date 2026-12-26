import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { runRetentionSchedulerEntry } from "./retention-scheduler.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const MIGRATION_106 = new URL("../migrations/106_public_audit_report_retention.sql", import.meta.url);
const MIGRATION_115 = new URL("../migrations/115_public_audit_inactivity_keeps_reports.sql", import.meta.url);
const MIGRATION_116 = new URL("../migrations/116_public_audit_inactivity_keeps_domain_reports.sql", import.meta.url);
const EXPIRED_DAYS = 100;
const REPORT_WINDOW_DAYS = 90;
const INACTIVITY_WINDOW_DAYS = 30;
// Margen de un minuto: la función compara el corte con now() de la base y el reloj del cliente puede adelantarse.
const BOUNDARY_MARGIN_MS = 60_000;
// Una fila más de las que admite el aviso de un ciclo.
const ROWS_OVER_NOTIFICATION_BOUND = 1_001;

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

function cutoffDaysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1_000 - BOUNDARY_MARGIN_MS);
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md (R1, migración 106).
// Se ejecuta como administrador de la base de pruebas, que es quien invoca las funciones con EXECUTE concedido.
describePostgres.sequential("public audit report retention with linked jobs PostgreSQL", () => {
  let admin: Pool;
  const hostnames: string[] = [];

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    if (hostnames.length > 0) {
      await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE hostname = ANY($1)", [hostnames]);
    }
    await admin.end();
  });

  async function seedDomain(): Promise<string> {
    const hostname = `report-retention-${randomUUID().replaceAll("-", "")}.example.org`;
    hostnames.push(hostname);
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [hostname],
    );
    return hostname;
  }

  // Informe publicado: se inserta como propietario (la inmutabilidad solo bloquea UPDATE y DELETE ajenos).
  async function seedReport(hostname: string, completedDaysAgo: number): Promise<string> {
    const id = randomUUID();
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json)
       VALUES ($1::uuid, $2, 'complete', now() - make_interval(days => $3),
         jsonb_build_object(
           'policyVersion', 'public-audit-published-report-v1',
           'reportId', $1::uuid::text,
           'hostname', $2::text,
           'profileVersion', 'public-audit-v1',
           'status', 'complete',
           'completedAt', to_jsonb(now() - make_interval(days => $3))
         ))`,
      [id, hostname, completedDaysAgo],
    );
    return id;
  }

  async function seedJob(hostname: string, reportId: string, finishedDaysAgo: number): Promise<string> {
    const inserted = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, finished_at, run_id, report_id)
       VALUES ($1, $2, 'complete', now() - make_interval(days => $3), $4, $5) RETURNING id`,
      [hostname, `https://${hostname}/privacy`, finishedDaysAgo, randomUUID(), reportId],
    );
    return inserted.rows[0]!.id;
  }

  async function reportExists(id: string): Promise<boolean> {
    const result = await admin.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM public.ds_public_audit_reports WHERE id = $1",
      [id],
    );
    return result.rows[0]!.count === 1;
  }

  async function readJob(id: string): Promise<{ state: string; finished_at: Date; report_id: string | null }> {
    const result = await admin.query<{ state: string; finished_at: Date; report_id: string | null }>(
      "SELECT state, finished_at, report_id FROM public.ds_public_audit_jobs WHERE id = $1",
      [id],
    );
    return result.rows[0]!;
  }

  it("purges an expired report linked to a job and keeps the job row without its report reference", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    const jobId = await seedJob(hostname, reportId, EXPIRED_DAYS);
    const jobBefore = await readJob(jobId);

    const purged = await admin.query<{ purged: number }>(
      "SELECT public.ds_purge_expired_reports($1) AS purged",
      [cutoffDaysAgo(REPORT_WINDOW_DAYS)],
    );

    expect(purged.rows[0]!.purged).toBeGreaterThanOrEqual(1);
    expect(await reportExists(reportId)).toBe(false);
    const jobAfter = await readJob(jobId);
    expect(jobAfter).toEqual({ ...jobBefore, report_id: null });
  });

  it("purges an expired report without a job", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
  });

  it("leaves reports younger than the window untouched, with their job reference", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 10);
    const jobId = await seedJob(hostname, reportId, 10);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(true);
    expect((await readJob(jobId)).report_id).toBe(reportId);
  });

  it("skips an expired report with published evidence instead of failing the whole purge", async () => {
    const hostname = await seedDomain();
    const retainedReportId = await seedReport(hostname, EXPIRED_DAYS);
    await admin.query(
      `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at)
       VALUES ($1, $2, $3, 'candidato_publicado', now() - make_interval(days => $4))`,
      [randomUUID(), randomUUID(), retainedReportId, EXPIRED_DAYS],
    );
    const purgedReportId = await seedReport(hostname, EXPIRED_DAYS);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(retainedReportId)).toBe(true);
    expect(await reportExists(purgedReportId)).toBe(false);
  });

  // Los eventos de custodia son inmutables: un informe citado solo por ellos (sin fila de registro) también se conserva.
  it("keeps an expired report referenced only by a custody event, even when a job links to it", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    const jobId = await seedJob(hostname, reportId, EXPIRED_DAYS);
    await admin.query(
      `INSERT INTO public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
       VALUES ($1, $2, $3, 'published')`,
      [randomUUID(), randomUUID(), reportId],
    );

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);
    await admin.query("SELECT public.ds_purge_inactive_public_reports($1)", [cutoffDaysAgo(INACTIVITY_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(true);
    expect((await readJob(jobId)).report_id).toBe(reportId);
  });

  // La política promete 90 días con el enlace disponible: la inactividad de 30 días no borra informes publicados.
  it("keeps published reports in the 30-day inactivity purge while the 90-day purge still deletes them", async () => {
    const hostname = await seedDomain();
    const recentReportId = await seedReport(hostname, 45);
    const recentJobId = await seedJob(hostname, recentReportId, 45);
    const expiredReportId = await seedReport(hostname, EXPIRED_DAYS);
    const expiredJobId = await seedJob(hostname, expiredReportId, EXPIRED_DAYS);

    await admin.query("SELECT public.ds_purge_inactive_public_reports($1)", [
      cutoffDaysAgo(INACTIVITY_WINDOW_DAYS),
    ]);

    expect(await reportExists(recentReportId)).toBe(true);
    expect(await reportExists(expiredReportId)).toBe(true);
    expect((await readJob(recentJobId)).report_id).toBe(recentReportId);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(recentReportId)).toBe(true);
    expect(await reportExists(expiredReportId)).toBe(false);
    expect((await readJob(expiredJobId)).report_id).toBeNull();
  });

  it("completes a scheduler cycle that removes more than 1000 rows", async () => {
    const hostname = await seedDomain();
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json)
       SELECT seeded.id, $1, 'complete', now() - make_interval(days => $2),
         jsonb_build_object(
           'policyVersion', 'public-audit-published-report-v1',
           'reportId', seeded.id::text,
           'hostname', $1::text,
           'profileVersion', 'public-audit-v1',
           'status', 'complete',
           'completedAt', to_jsonb(now() - make_interval(days => $2))
         )
       FROM (SELECT gen_random_uuid() AS id FROM generate_series(1, $3)) AS seeded`,
      [hostname, EXPIRED_DAYS, ROWS_OVER_NOTIFICATION_BOUND],
    );
    const directory = mkdtempSync(join(tmpdir(), "ds-retention-bound-"));
    const urlFile = join(directory, "database-url");
    // Solo pasa la validación de configuración: la conexión real es la de la base de pruebas.
    writeFileSync(urlFile, "postgresql://ds_retention:unused@development-security-database:5432/desarrollo_seguro");
    const controller = new AbortController();
    const stdout: string[] = [];
    const stderr: string[] = [];
    const record = (lines: string[]) => (line: string) => {
      lines.push(line);
      controller.abort();
    };

    try {
      const exitCode = await runRetentionSchedulerEntry(
        { DS_RETENTION_DATABASE_URL_FILE: urlFile },
        {
          signal: controller.signal,
          stdout: record(stdout),
          stderr: record(stderr),
          createPool: () => ({ query: admin.query.bind(admin), end: async () => {} }),
        },
      );

      expect(stderr).toEqual([]);
      expect(exitCode).toBe(0);
      expect(stdout.map((line) => JSON.parse(line))).toEqual([
        expect.objectContaining({ category: "retention_cycle_completed", affectedCount: 1_000 }),
      ]);
      const remaining = await admin.query<{ count: number }>(
        "SELECT count(*)::integer AS count FROM public.ds_public_audit_reports WHERE hostname = $1",
        [hostname],
      );
      expect(remaining.rows[0]!.count).toBe(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("applies migration 115 twice without overwriting a definition that already keeps reports", async () => {
    const sql = readFileSync(MIGRATION_115, "utf8");
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `CREATE OR REPLACE FUNCTION public.ds_purge_inactive_public_reports(p_cutoff timestamptz)
         RETURNS integer LANGUAGE sql AS 'SELECT 4242'`,
      );
      await client.query(sql);
      await client.query(sql);
      const result = await client.query<{ source: string }>(
        `SELECT prosrc AS source FROM pg_proc
         WHERE oid = 'public.ds_purge_inactive_public_reports(timestamptz)'::regprocedure`,
      );
      expect(result.rows[0]!.source).toBe("SELECT 4242");
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("stores the job-report reference with ON DELETE SET NULL and applies migration 106 twice", async () => {
    const sql = readFileSync(MIGRATION_106, "utf8");
    await admin.query(sql);
    await admin.query(sql);
    // La 106 repone su purga de inactividad; la 115 debe volver a quedar aplicada para el resto del clúster.
    await admin.query(readFileSync(MIGRATION_115, "utf8"));
    await admin.query(readFileSync(MIGRATION_116, "utf8"));
    const constraint = await admin.query<{ confdeltype: string }>(
      `SELECT confdeltype::text AS confdeltype FROM pg_constraint
       WHERE conname = 'ds_public_audit_jobs_report_id_fkey'`,
    );
    // 'n' = SET NULL en pg_constraint.confdeltype.
    expect(constraint.rows[0]?.confdeltype).toBe("n");
  });
});
