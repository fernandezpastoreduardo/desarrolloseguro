import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const MIGRATION_103 = new URL("../migrations/103_public_audit_report_retention.sql", import.meta.url);
const MIGRATION_105 = new URL("../migrations/105_public_audit_report_retention_hold.sql", import.meta.url);
const EXPIRED_DAYS = 100;
const REPORT_WINDOW_DAYS = 90;
const INACTIVITY_WINDOW_DAYS = 30;
// Margen de un minuto: la función compara el corte con now() de la base y el reloj del cliente puede adelantarse.
const BOUNDARY_MARGIN_MS = 60_000;

function runtimeUrl(): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  return url.toString();
}

function cutoffDaysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1_000 - BOUNDARY_MARGIN_MS);
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-report-retention-v1.md (R1, migración 103).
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

  // Dictamen 34, A1: sin exclusión por evidencia publicada; el registro sobrevive al informe sin FK.
  async function seedPublishedEvidence(reportId: string, holdStatus: "none" | "active" | "lifted"): Promise<string> {
    const evidenceRef = randomUUID();
    const runId = randomUUID();
    if (holdStatus === "none") {
      await admin.query(
        `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at)
         VALUES ($1, $2, $3, 'candidato_publicado', now() - make_interval(days => $4))`,
        [runId, evidenceRef, reportId, EXPIRED_DAYS],
      );
      await admin.query(
        `INSERT INTO public.ds_public_audit_evidence_retention_events(run_id, evidence_ref, report_id, event_type)
         VALUES ($1, $2, $3, 'published')`,
        [runId, evidenceRef, reportId],
      );
    } else if (holdStatus === "active") {
      await admin.query(
        `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at,
           hold_status, hold_placed_at)
         VALUES ($1, $2, $3, 'candidato_publicado', now() - make_interval(days => $4), 'active', now())`,
        [runId, evidenceRef, reportId, EXPIRED_DAYS],
      );
    } else {
      await admin.query(
        `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at,
           hold_status, hold_placed_at, hold_lifted_at, hold_reason, hold_legal_review_date)
         VALUES ($1, $2, $3, 'candidato_publicado', now() - make_interval(days => $4), 'lifted',
           now() - interval '1 day', now(), 'revisión de expediente', current_date)`,
        [runId, evidenceRef, reportId, EXPIRED_DAYS],
      );
    }
    return runId;
  }

  it("purges an expired report with published evidence and no hold; the registry outlives the report", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    const runId = await seedPublishedEvidence(reportId, "none");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    const registry = await admin.query<{ report_id: string; clase: string }>(
      "SELECT report_id, clase FROM public.ds_public_audit_evidence_retention WHERE run_id = $1",
      [runId],
    );
    expect(registry.rows).toEqual([{ report_id: reportId, clase: "candidato_publicado" }]);
    const events = await admin.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM public.ds_public_audit_evidence_retention_events WHERE run_id = $1",
      [runId],
    );
    expect(events.rows[0]?.count).toBeGreaterThanOrEqual(1);
  });

  it("keeps an expired report under an active hold without failing the rest of the purge", async () => {
    const hostname = await seedDomain();
    const heldReportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(heldReportId, "active");
    const purgedReportId = await seedReport(hostname, EXPIRED_DAYS);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(heldReportId)).toBe(true);
    expect(await reportExists(purgedReportId)).toBe(false);
  });

  it("purges an expired report whose hold has been lifted", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(reportId, "lifted");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
  });

  it("purges expired inactive public reports with a linked job and keeps those under an active hold", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    const jobId = await seedJob(hostname, reportId, EXPIRED_DAYS);
    const heldReportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(heldReportId, "active");

    await admin.query("SELECT public.ds_purge_inactive_public_reports($1)", [
      cutoffDaysAgo(INACTIVITY_WINDOW_DAYS),
    ]);

    expect(await reportExists(reportId)).toBe(false);
    expect((await readJob(jobId)).report_id).toBeNull();
    expect(await reportExists(heldReportId)).toBe(true);
  });

  // Decisión del desarrollador (2026-12-24): resumen con huella tras 90 días, sustitución y plazo de 12 meses.
  async function reportHash(id: string): Promise<string> {
    const result = await admin.query<{ sha: string }>(
      "SELECT encode(sha256(convert_to(report_json::text, 'UTF8')), 'hex') AS sha FROM public.ds_public_audit_reports WHERE id = $1",
      [id],
    );
    return result.rows[0]!.sha;
  }

  async function summaryOf(id: string): Promise<{ report_id: string; hostname: string; status: string; score_value: number | null; report_sha256: string } | undefined> {
    const result = await admin.query<{ report_id: string; hostname: string; status: string; score_value: number | null; report_sha256: string }>(
      `SELECT report_id, hostname, status, score_value, report_sha256
       FROM public.ds_public_audit_report_summaries WHERE report_id = $1`,
      [id],
    );
    return result.rows[0];
  }

  it("keeps a summary with the report hash after the detail is purged", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    const expectedHash = await reportHash(reportId);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    expect(await summaryOf(reportId)).toEqual({
      report_id: reportId,
      hostname,
      status: "complete",
      score_value: null,
      report_sha256: expectedHash,
    });
    const columns = await admin.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'ds_public_audit_report_summaries' AND column_name = 'report_json'`,
    );
    expect(columns.rows[0]?.count).toBe(0);
  });

  it("does not keep a summary for a report substituted by a newer report of the same domain", async () => {
    const hostname = await seedDomain();
    const substitutedId = await seedReport(hostname, EXPIRED_DAYS);
    const newerId = await seedReport(hostname, 50);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(substitutedId)).toBe(false);
    expect(await summaryOf(substitutedId)).toBeUndefined();
    expect(await reportExists(newerId)).toBe(true);
    expect(await summaryOf(newerId)).toBeUndefined();
  });

  it("removes the summary of a report older than twelve months", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 400);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    expect(await summaryOf(reportId)).toBeUndefined();
  });

  it("keeps an expired report and creates no summary while its hold is active", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(reportId, "active");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(true);
    expect(await summaryOf(reportId)).toBeUndefined();
  });

  it("rejects updates to the summary table", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    await expect(
      admin.query("UPDATE public.ds_public_audit_report_summaries SET status = 'incomplete' WHERE report_id = $1", [reportId]),
    ).rejects.toThrow("public_audit_report_summary_immutable");
  });

  it("applies migrations 103 and 105 twice; the registry has no foreign key to reports", async () => {
    for (const file of [MIGRATION_103, MIGRATION_105]) {
      const sql = readFileSync(file, "utf8");
      await admin.query(sql);
      await admin.query(sql);
    }
    const constraint = await admin.query<{ confdeltype: string }>(
      `SELECT confdeltype::text AS confdeltype FROM pg_constraint
       WHERE conname = 'ds_public_audit_jobs_report_id_fkey'`,
    );
    // 'n' = SET NULL en pg_constraint.confdeltype.
    expect(constraint.rows[0]?.confdeltype).toBe("n");
    const registryFk = await admin.query<{ count: number }>(
      `SELECT count(*)::integer AS count FROM pg_constraint
       WHERE conrelid IN ('public.ds_public_audit_evidence_retention'::regclass,
                          'public.ds_public_audit_evidence_retention_events'::regclass)
         AND contype = 'f' AND confrelid = 'public.ds_public_audit_reports'::regclass`,
    );
    expect(registryFk.rows[0]?.count).toBe(0);
  });
});
