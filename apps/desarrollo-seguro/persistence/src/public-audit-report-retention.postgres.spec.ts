import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool, type PoolClient } from "pg";
import { runDevelopmentSecurityMigrations } from "./run-migrations.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publicAuditReportSha256V1 } from "./public-audit-report-hash.js";
import { CANONICAL_VECTOR } from "./public-audit-report-hash-vector.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const MIGRATION_106 = new URL("../migrations/106_public_audit_report_retention.sql", import.meta.url);
const MIGRATION_115 = new URL("../migrations/115_public_audit_inactivity_keeps_reports.sql", import.meta.url);
const MIGRATION_110 = new URL("../migrations/110_public_audit_summary_coverage.sql", import.meta.url);
const MIGRATION_107 = new URL("../migrations/107_public_audit_report_retention_hold.sql", import.meta.url);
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
  async function seedReport(hostname: string, completedDaysAgo: number, extra: object = {}): Promise<string> {
    const id = randomUUID();
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json, run_json, capture_facts_json)
       VALUES ($1::uuid, $2, 'complete', now() - make_interval(days => $3),
         jsonb_build_object(
           'runId', md5($1::uuid::text)::uuid::text,
           'policyVersion', 'public-audit-published-report-v2',
           'summaryCode', 'audit_complete',
           'coverage', jsonb_build_object('essentialObservationStatus', 'complete'),
           'findings', '[]'::jsonb,
           'evidence', '[]'::jsonb,
           'score', jsonb_build_object('state', 'scored', 'value', null),
           'reportId', $1::uuid::text,
           'hostname', $2::text,
           'profileVersion', 'public-audit-v1',
           'status', 'complete',
           'completedAt', to_jsonb(now() - make_interval(days => $3))
         ) || $4::jsonb,
         jsonb_build_object('policyVersion', 'public-audit-run-v2', 'runId', md5($1::uuid::text)::uuid::text, 'hostname', $2::text),
         jsonb_build_object('contractVersion', 2, 'runId', md5($1::uuid::text)::uuid::text, 'requestedHostname', $2::text))`,
      [id, hostname, completedDaysAgo, extra],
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

  async function holdFileCount(id: string): Promise<number> {
    const result = await admin.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM public.ds_public_audit_report_hold_files WHERE report_id = $1",
      [id],
    );
    return result.rows[0]!.count;
  }

  it("files a held expired report apart without failing the rest of the purge", async () => {
    const hostname = await seedDomain();
    const heldReportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(heldReportId, "active");
    const purgedReportId = await seedReport(hostname, EXPIRED_DAYS);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(heldReportId)).toBe(false);
    expect(await holdFileCount(heldReportId)).toBe(1);
    expect(await reportExists(purgedReportId)).toBe(false);
    expect(await holdFileCount(purgedReportId)).toBe(0);
    await expect(
      admin.query("UPDATE public.ds_public_audit_report_hold_files SET hostname = 'x' WHERE report_id = $1", [heldReportId]),
    ).rejects.toThrow("public_audit_report_summary_immutable");

    await admin.query(
      `UPDATE public.ds_public_audit_evidence_retention SET hold_status = 'lifted', hold_lifted_at = now(),
         hold_reason = 'cierre del expediente', hold_legal_review_date = current_date WHERE report_id = $1`,
      [heldReportId],
    );
    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);
    expect(await holdFileCount(heldReportId)).toBe(0);
  });

  it("gives no runtime role access to the hold files, the summaries or their source", async () => {
    const result = await admin.query<{ allowed: boolean }>(
      `SELECT bool_or(has_table_privilege(role, relation, 'SELECT, INSERT, UPDATE, DELETE')) AS allowed
       FROM unnest(ARRAY['ds_api', 'ds_read', 'ds_worker', 'ds_retention']::text[]) AS role
       JOIN pg_roles ON pg_roles.rolname = role
       CROSS JOIN unnest(ARRAY['public.ds_public_audit_report_hold_files', 'public.ds_public_audit_report_summaries',
         'public.ds_public_audit_report_summary_source']) AS relation`,
    );
    expect(result.rows[0]?.allowed).toBe(false);
  });

  it("purges an expired report whose hold has been lifted", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    await seedPublishedEvidence(reportId, "lifted");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
  });

  it("the 30-day inactivity purge leaves public audit reports to the 90-day regime", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 40);
    const jobId = await seedJob(hostname, reportId, 40);

    await admin.query("SELECT public.ds_purge_inactive_public_reports($1)", [
      cutoffDaysAgo(INACTIVITY_WINDOW_DAYS),
    ]);

    expect(await reportExists(reportId)).toBe(true);
    expect((await readJob(jobId)).report_id).toBe(reportId);
  });

  // Decisión del desarrollador (2026-12-24): resumen con huella tras 90 días, sustitución y plazo de 12 meses.
  async function reportHash(id: string): Promise<string> {
    const result = await admin.query<{ report_json: unknown }>(
      "SELECT report_json FROM public.ds_public_audit_reports WHERE id = $1",
      [id],
    );
    return publicAuditReportSha256V1(result.rows[0]!.report_json);
  }

  async function summaryOf(id: string): Promise<{ report_id: string; hostname: string; status: string; score_value: number | null; report_sha256: string } | undefined> {
    const result = await admin.query<{ report_id: string; hostname: string; status: string; score_value: number | null; report_sha256: string }>(
      `SELECT report_id, hostname, status, score_value, report_sha256
       FROM public.ds_public_audit_report_summaries WHERE report_id = $1`,
      [id],
    );
    return result.rows[0];
  }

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

  // nodo/RET1 (116) redefine la purga de inactividad; la 107 se aplica después en producción y no debe deshacerlo.
  it("migration 107 leaves the inactivity purge as a later migration defined it", async () => {
    const client = await admin.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `CREATE OR REPLACE FUNCTION public.ds_purge_inactive_public_reports(p_cutoff timestamptz)
         RETURNS integer LANGUAGE sql AS 'SELECT 4242'`,
      );
      await client.query(readFileSync(MIGRATION_107, "utf8"));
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

  async function publicSummaryOf(id: string): Promise<{ report_id: string } | undefined> {
    const result = await admin.query<{ report_id: string }>(
      "SELECT report_id FROM public.ds_read_public_audit_report_summary($1)",
      [id],
    );
    return result.rows[0];
  }

  it("keeps the internal summary of a substituted report and hides it from the public read", async () => {
    const hostname = await seedDomain();
    const substitutedId = await seedReport(hostname, EXPIRED_DAYS);
    const newerId = await seedReport(hostname, 50);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(substitutedId)).toBe(false);
    expect((await summaryOf(substitutedId))?.report_id).toBe(substitutedId);
    expect(await publicSummaryOf(substitutedId)).toBeUndefined();
    expect(await reportExists(newerId)).toBe(true);
    expect(await summaryOf(newerId)).toBeUndefined();
  });

  it("keeps the internal summary of a report older than twelve months and hides it from the public read", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 400);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    expect((await summaryOf(reportId))?.report_id).toBe(reportId);
    expect(await publicSummaryOf(reportId)).toBeUndefined();
  });

  // Registro interno mínimo: 12 meses de resumen público + 5 años internos (provisional, decisión confirmada).
  // Se inserta como propietario con una antigüedad dada (intervalo SQL) para no esperar años reales.
  async function seedInternalSummary(hostname: string, id: string, age: string): Promise<void> {
    await admin.query(
      `INSERT INTO public.ds_public_audit_report_summaries
         (report_id, hostname, profile_version, status, completed_at, summary_code, score_value, methodology, report_sha256)
       VALUES ($1::uuid, $2, 'public-audit-v1', 'complete', now() - $3::interval, 'audit_complete', NULL, 'previous', $4)`,
      [id, hostname, age, "0".repeat(64)],
    );
  }

  it("keeps the internal summary until five years after the twelve-month window", async () => {
    const hostname = await seedDomain();
    const summaryId = randomUUID();
    await seedInternalSummary(hostname, summaryId, "5 years 11 months");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect((await summaryOf(summaryId))?.report_id).toBe(summaryId);
  });

  it("deletes the internal summary once five years after the twelve-month window have passed", async () => {
    const hostname = await seedDomain();
    const summaryId = randomUUID();
    await seedInternalSummary(hostname, summaryId, "6 years 1 day");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await summaryOf(summaryId)).toBeUndefined();
  });

  it("keeps an internal summary beyond the five-year window while its report is on hold", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 400);
    await seedPublishedEvidence(reportId, "active");
    await seedInternalSummary(hostname, reportId, "7 years");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect((await summaryOf(reportId))?.report_id).toBe(reportId);
  });

  it("summarises an expired policy v1 report at ninety days", async () => {
    const hostname = await seedDomain();
    const reportId = randomUUID();
    await admin.query(
      `INSERT INTO public.ds_public_audit_reports(id, hostname, status, completed_at, report_json)
       VALUES ($1::uuid, $2, 'complete', now() - make_interval(days => $3),
         jsonb_build_object('policyVersion', 'public-audit-published-report-v1', 'summaryCode', 'audit_complete',
           'hostname', $2::text))`,
      [reportId, hostname, EXPIRED_DAYS],
    );

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    const summary = await summaryOf(reportId);
    expect(summary?.hostname).toBe(hostname);
    expect(summary?.report_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("keeps the internal summary of a held report and keeps only the hold file for the detail", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, 400);
    await seedPublishedEvidence(reportId, "active");

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    expect(await reportExists(reportId)).toBe(false);
    expect((await summaryOf(reportId))?.report_id).toBe(reportId);
    expect(await publicSummaryOf(reportId)).toBeUndefined();
    expect(await holdFileCount(reportId)).toBe(1);
  });

  it("rejects updates to the summary table", async () => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS);
    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    await expect(
      admin.query("UPDATE public.ds_public_audit_report_summaries SET status = 'incomplete' WHERE report_id = $1", [reportId]),
    ).rejects.toThrow("public_audit_report_summary_immutable");
  });

  // Lectura pública: la edad se evalúa al leer, haya corrido o no la purga.
  async function publicRead(id: string): Promise<{ full: number; summary: number }> {
    const full = await admin.query("SELECT report_id FROM public.ds_read_public_audit_report($1)", [id]);
    const summary = await admin.query("SELECT report_id FROM public.ds_read_public_audit_report_summary($1)", [id]);
    return { full: full.rows.length, summary: summary.rows.length };
  }

  it.each([
    [89, "none", { full: 1, summary: 0 }],
    [91, "none", { full: 0, summary: 1 }],
    [91, "active", { full: 0, summary: 1 }],
    [400, "none", { full: 0, summary: 0 }],
    [400, "active", { full: 0, summary: 0 }],
  ] as const)("public read of a %i-day report with hold %s", async (days, holdStatus, expected) => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, days);
    if (holdStatus === "active") await seedPublishedEvidence(reportId, "active");

    expect(await publicRead(reportId)).toEqual(expected);
  });

  it("publishes neither report nor summary once substituted after 90 days, nor for an excluded domain", async () => {
    const hostname = await seedDomain();
    const olderId = await seedReport(hostname, 120);
    await seedReport(hostname, 100);
    expect(await publicRead(olderId)).toEqual({ full: 0, summary: 0 });

    const excluded = await seedDomain();
    const excludedId = await seedReport(excluded, 100);
    await admin.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1", [excluded]);
    expect(await publicRead(excludedId)).toEqual({ full: 0, summary: 0 });
  });

  it("lists only complete reports in the history", async () => {
    const hostname = await seedDomain();
    const heldId = await seedReport(hostname, 100);
    await seedPublishedEvidence(heldId, "active");
    const freshId = await seedReport(hostname, 10);

    const history = await admin.query<{ report_id: string }>(
      "SELECT report_id FROM public.ds_read_public_audit_v2_history($1, 12)",
      [hostname],
    );
    expect(history.rows.map((row) => row.report_id)).toEqual([freshId]);
  });

  const HTTP_NOTE = {
    status: "complete",
    coverage: { essentialObservationStatus: "incomplete" },
    findings: [{ findingCode: "https_redirect_missing", status: "accredited", severity: "grave" }],
    evidence: [{ type: "transport_http_homepage", statusCode: 200 }],
    scoreV3: { score: 50, provisional: true },
  };

  it.each([
    ["previous score", { score: { state: "scored", value: 72 } }, { score_value: 72, methodology: "previous", score_note: null }],
    ["current score", { scoreV3: { score: 64, provisional: false } }, { score_value: 64, methodology: "current", score_note: null }],
    ["provisional score", { scoreV3: { score: 64, provisional: true } }, { score_value: 64, methodology: "current", score_note: "provisional" }],
    ["unavailable score", { scoreV3: { score: null, provisional: true } }, { score_value: null, methodology: "current", score_note: null }],
    ["unencrypted HTTP note (T1)", HTTP_NOTE, { score_value: null, methodology: "current", score_note: "provisional_http" }],
    ["single score, rubric V4", { rubricVersion: "public-audit-rubric-v4", score: { state: "scored", value: 81 } }, { score_value: 81, methodology: "current", score_note: null }],
    ["single score, rubric V5", { rubricVersion: "public-audit-rubric-v5", score: { state: "scored", value: 72 } }, { score_value: 72, methodology: "current", score_note: null }],
    ["rubric V5 not evaluable", { rubricVersion: "public-audit-rubric-v5", score: { state: "not_evaluable", value: null } }, { score_value: null, methodology: "current", score_note: null }],
    ["rubric V5 has no HTTP note", { ...HTTP_NOTE, scoreV3: undefined, rubricVersion: "public-audit-rubric-v5", score: { state: "scored", value: 40 } }, { score_value: 40, methodology: "current", score_note: null }],
  ])("summarizes what the report showed: %s", async (_name, extra, expected) => {
    const hostname = await seedDomain();
    const reportId = await seedReport(hostname, EXPIRED_DAYS, extra);

    await admin.query("SELECT public.ds_purge_expired_reports($1)", [cutoffDaysAgo(REPORT_WINDOW_DAYS)]);

    const result = await admin.query(
      "SELECT score_value, methodology, score_note FROM public.ds_public_audit_report_summaries WHERE report_id = $1",
      [reportId],
    );
    expect(result.rows).toEqual([expected]);
  });

  it("serializes the documented canonical vector in SQL exactly as TypeScript does", async () => {
    const result = await admin.query<{ canonical: string; sha: string }>(
      `SELECT public.ds_canonical_json_v1($1::jsonb) AS canonical,
         encode(sha256(convert_to(public.ds_canonical_json_v1($1::jsonb), 'UTF8')), 'hex') AS sha`,
      [CANONICAL_VECTOR.source],
    );
    expect(result.rows[0]).toEqual({ canonical: CANONICAL_VECTOR.canonical, sha: CANONICAL_VECTOR.sha256 });
  });

  it("applies migrations 105 and 106 twice; the registry has no foreign key to reports", async () => {
    for (const file of [MIGRATION_106, MIGRATION_107, MIGRATION_115, MIGRATION_110]) {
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

const AFTER_MAIN = [
  "107_public_audit_report_retention_hold",
  "108_public_audit_failure_stage",
  "109_public_audit_report_rectification",
  "110_public_audit_summary_coverage",
  "113_report_badge_without_expiry",
  "114_retention_custody_and_metrics",
];
// Producción tiene la 106 y la 115 de main: las de INT5C llegan después, aunque en la lista vayan antes que la 115.
describePostgres.sequential("upgrade order from main (106, 115) PostgreSQL", () => {
  const names = ["development_security_test_upgrade", "development_security_test_fresh"] as const;
  let admin: Pool;
  const pools: Pool[] = [];

  async function database(name: string): Promise<Pool> {
    await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.query(`CREATE DATABASE ${name} OWNER ds_migrator`);
    const url = new URL(runtimeUrl());
    url.pathname = `/${name}`;
    const pool = new Pool({ connectionString: url.toString(), max: 1, options: "-c role=ds_migrator" });
    pools.push(pool);
    await pool.query(
      "CREATE TABLE ds_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    return pool;
  }

  const schema = async (pool: Pool) => (await pool.query<{ item: string }>(
    `SELECT pg_get_functiondef(p.oid) || coalesce(p.proacl::text, '') AS item FROM pg_proc AS p
       WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'ds\\_%'
     UNION ALL SELECT c.conname || ' ' || pg_get_constraintdef(c.oid) FROM pg_constraint AS c
       WHERE c.connamespace = 'public'::regnamespace
     UNION ALL SELECT v.viewname || ' ' || v.definition FROM pg_views AS v WHERE v.schemaname = 'public'
     UNION ALL SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable
       FROM information_schema.columns WHERE table_schema = 'public'
     ORDER BY 1`,
  )).rows.map((row) => row.item);

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await Promise.all(pools.map((pool) => pool.end()));
    for (const name of names) await admin.query(`DROP DATABASE IF EXISTS ${name}`);
    await admin.end();
  });

  it("applies 107 to 110 over a main database and ends with the same schema as a new one", async () => {
    const upgraded = await database(names[0]);
    await upgraded.query("INSERT INTO ds_schema_migrations(version) SELECT unnest($1::text[])", [AFTER_MAIN]);
    await runDevelopmentSecurityMigrations(upgraded);
    const applied = async () => (await upgraded.query<{ version: string }>(
      "SELECT version FROM ds_schema_migrations WHERE version >= '106' ORDER BY applied_at, version",
    )).rows.map((row) => row.version);
    // Estado de producción: la 106 y la 115 aplicadas y ninguna de las tablas de INT5C.
    await upgraded.query("DELETE FROM ds_schema_migrations WHERE version = ANY($1)", [AFTER_MAIN]);
    await expect(upgraded.query("SELECT to_regclass('public.ds_public_audit_report_summaries') AS t"))
      .resolves.toMatchObject({ rows: [{ t: null }] });

    await runDevelopmentSecurityMigrations(upgraded);
    const fresh = await database(names[1]);
    await runDevelopmentSecurityMigrations(fresh);

    expect((await applied()).slice(-AFTER_MAIN.length)).toEqual(AFTER_MAIN);
    expect(await schema(upgraded)).toEqual(await schema(fresh));
  }, 240_000);
});

// Dictamen 53, puntos 2 y 21 (migración 114). Todo ocurre en una transacción que se deshace.
describePostgres.sequential("technical metrics and custody retention PostgreSQL (114)", () => {
  let admin: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
  });

  afterAll(async () => {
    await admin.end();
  });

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

  async function seedRun(client: PoolClient, profile: string, daysAgo: number): Promise<string> {
    const hostname = `metrics-${randomUUID().replaceAll("-", "")}.example.org`;
    const id = randomUUID();
    await client.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', $2)",
      [hostname, profile],
    );
    // Sin trabajo de análisis: solo importa la ejecución y sus métricas.
    await client.query("SET LOCAL session_replication_role = replica");
    await client.query(
      `INSERT INTO public.ds_scan_runs(id, job_id, hostname, profile_version, scanner_version, vantage, trigger,
         started_at, completed_at, expires_at, verdict, scope_json)
       VALUES ($1, $1, $2, $3, 'test', 'same_vps', 'requested', now() - make_interval(days => $4), now() - make_interval(days => $4),
         now() - make_interval(days => $4) + interval '60 minutes', 'pass', '{}')`,
      [id, hostname, profile, daysAgo],
    );
    await client.query("SET LOCAL session_replication_role = origin");
    await client.query(
      "INSERT INTO public.ds_scan_metrics(run_id, requests_count, bytes_count, duration_ms, pages_count) VALUES ($1, 1, 1, 1, 1)",
      [id],
    );
    return id;
  }

  async function holdEvidence(client: PoolClient, status: "active" | "lifted", ageYears: number, reportId: string | null = null): Promise<string> {
    const runId = randomUUID();
    await client.query(
      `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at,
         hold_status, hold_placed_at, hold_lifted_at, hold_reason, hold_legal_review_date)
       VALUES ($1, $1, $4::uuid, CASE WHEN $4::uuid IS NOT NULL THEN 'candidato_publicado' END,
         CASE WHEN $4::uuid IS NOT NULL THEN now() - make_interval(years => $3 + 1) END,
         $2::text, now() - make_interval(years => $3, days => 1),
         CASE WHEN $2 = 'lifted' THEN now() - make_interval(years => $3, hours => 1) END,
         CASE WHEN $2 = 'lifted' THEN 'closed' END, CASE WHEN $2 = 'lifted' THEN current_date END)`,
      [runId, status, ageYears, reportId],
    );
    return runId;
  }

  async function seedRectification(client: PoolClient, reportId: string, ageYears: number): Promise<void> {
    await client.query(
      `INSERT INTO public.ds_public_audit_report_rectifications(report_id, report_public_json, report_sha256,
         report_rules_version, report_published_at, sequence, previous_version_text, previous_version_sha256,
         posterior_version_text, posterior_version_sha256, reviewed_at, reason, approver, annotated_at)
       VALUES ($1, '{}'::jsonb, repeat('a', 64), 'rules', now(), 1, 'before', repeat('a', 64), 'after', repeat('b', 64),
         now(), 'wording_error', 'tester', now() - make_interval(years => $2, days => 1))`,
      [reportId, ageYears],
    );
  }

  const fiveYearCutoff = "now() - interval '5 years' - interval '1 minute'";

  it("deletes technical metrics 30 days after the last activity in every profile and keeps the run", async () => {
    await rolledBack(async (client) => {
      const old = [await seedRun(client, "domain-v4", 31), await seedRun(client, "public-audit-v1", 31)];
      const recent = await seedRun(client, "domain-v4", 29);

      await client.query("SELECT public.ds_purge_scan_technical_metrics(now() - interval '30 days' - interval '1 minute')");

      const metrics = await client.query<{ run_id: string }>(
        "SELECT run_id FROM public.ds_scan_metrics WHERE run_id = ANY($1)", [[...old, recent]]);
      expect(metrics.rows.map((row) => row.run_id)).toEqual([recent]);
      const runs = await client.query("SELECT 1 FROM public.ds_scan_runs WHERE id = ANY($1)", [[...old, recent]]);
      expect(runs.rowCount).toBe(3);
    });
  });

  it("refuses cutoffs inside the promised windows", async () => {
    for (const statement of [
      "SELECT public.ds_purge_scan_technical_metrics(now() - interval '29 days')",
      "SELECT public.ds_purge_expired_custody_records(now() - interval '4 years')",
    ]) {
      await rolledBack(async (client) => {
        await expect(client.query(statement)).rejects.toThrow("retention_window_not_reached");
      });
    }
  });

  it("deletes rectification history five years after it, never while the report or a hold still needs it", async () => {
    await rolledBack(async (client) => {
      const [expired, recent, held, published] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
      await seedRectification(client, expired, 5);
      await seedRectification(client, recent, 4);
      await seedRectification(client, held, 6);
      await seedRectification(client, published, 6);
      await client.query(
        `INSERT INTO public.ds_public_audit_evidence_retention(run_id, evidence_ref, report_id, clase, published_at, hold_status, hold_placed_at)
         VALUES ($1, $1, $2, 'candidato_publicado', now(), 'active', now())`,
        [randomUUID(), held],
      );
      await client.query(
        `INSERT INTO public.ds_public_audit_report_summaries(report_id, hostname, profile_version, status, completed_at,
           summary_code, methodology, report_sha256)
         VALUES ($1, 'kept.example.org', 'public-audit-v1', 'complete', now(), 'audit_complete', 'current', repeat('a', 64))`,
        [published],
      );

      await client.query(`SELECT public.ds_purge_expired_custody_records(${fiveYearCutoff})`);

      const left = await client.query<{ report_id: string }>(
        "SELECT report_id FROM public.ds_public_audit_report_rectifications WHERE report_id = ANY($1)",
        [[expired, recent, held, published]],
      );
      expect(left.rows.map((row) => row.report_id).sort()).toEqual([recent, held, published].sort());
    });
  });

  it("deletes a custody record five years after it was closed, never an open one", async () => {
    await rolledBack(async (client) => {
      const closed = await holdEvidence(client, "lifted", 5);
      const recent = await holdEvidence(client, "lifted", 4);
      const open = await holdEvidence(client, "active", 7);

      await client.query(`SELECT public.ds_purge_expired_custody_records(${fiveYearCutoff})`);

      const left = await client.query<{ run_id: string }>(
        "SELECT run_id FROM public.ds_public_audit_evidence_retention WHERE run_id = ANY($1)", [[closed, recent, open]]);
      expect(left.rows.map((row) => row.run_id).sort()).toEqual([recent, open].sort());
    });
  });

  it("marks a report as superseded only when a later one of the same domain exists", async () => {
    await rolledBack(async (client) => {
      const hostname = `superseded-${randomUUID().replaceAll("-", "")}.example.org`;
      const [older, newer, alone] = [randomUUID(), randomUUID(), randomUUID()];
      for (const [reportId, host, daysAgo] of [[older, hostname, 200], [newer, hostname, 120], [alone, `other-${hostname}`, 200]] as const) {
        await client.query(
          `INSERT INTO public.ds_public_audit_report_summaries(report_id, hostname, profile_version, status, completed_at,
             summary_code, methodology, report_sha256)
           VALUES ($1, $2, 'public-audit-v1', 'complete', now() - make_interval(days => $3), 'audit_complete', 'current', repeat('a', 64))`,
          [reportId, host, daysAgo],
        );
      }
      const superseded = async (reportId: string): Promise<boolean> => (await client.query<{ value: boolean }>(
        "SELECT public.ds_public_audit_report_superseded($1) AS value", [reportId])).rows[0]!.value;

      await expect(superseded(older)).resolves.toBe(true);
      await expect(superseded(newer)).resolves.toBe(false);
      await expect(superseded(alone)).resolves.toBe(false);
    });
  });

  it("counts an open hold as due for review after a year, until a review is recorded", async () => {
    await rolledBack(async (client) => {
      const due = async (): Promise<number> => (await client.query<{ due: number }>(
        "SELECT public.ds_count_public_audit_holds_due_review(now()) AS due")).rows[0]!.due;
      const before = await due();
      const old = await holdEvidence(client, "active", 2);
      await holdEvidence(client, "active", 0);
      await holdEvidence(client, "lifted", 2);
      expect(await due()).toBe(before + 1);

      await client.query("SELECT public.ds_record_public_audit_hold_review_v1($1, $1, 'tester')", [old]);
      expect(await due()).toBe(before);
    });
  });
});
