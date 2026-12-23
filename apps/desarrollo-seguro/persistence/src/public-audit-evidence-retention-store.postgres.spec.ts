import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { PostgresPublicAuditJobStore } from "./public-audit-job-store.js";
import { PostgresPublicAuditEvidenceRetentionStore } from "./public-audit-evidence-retention-store.js";
import { PostgresPublicAuditV2ReportStore } from "./public-audit-v2-report-store.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
type RequestedUrl404Context = Parameters<PostgresPublicAuditV2ReportStore["publishV2UnderLease"]>[3];
const WORKER_PASSWORD = "desarrollo-seguro-worker-test-only";
const API_PASSWORD = "desarrollo-seguro-api-test-only";
const BROWSER_AGGREGATE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);

function runtimeUrl(username?: string, password?: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  if (username !== undefined) url.username = username;
  if (password !== undefined) url.password = password;
  return url.toString();
}

type Aggregate = {
  run: Record<string, unknown>;
  captureFacts: Record<string, unknown>;
  report: { reportId: string; runId: string; hostname: string; evidence: { evidenceRef: string }[]; findings: { status: string; evidenceRefs: string[] }[] };
  requestedUrl404Context: unknown;
};

/**
 * Agregado V2 real con browser facts (fixture compartida). Se reescriben los identificadores y el host para que la
 * prueba sea independiente de otras suites del mismo cluster; la forma y las citas del informe no cambian.
 */
function freshAggregate(): { aggregate: Aggregate; hostname: string; reportId: string; runId: string } {
  const original = JSON.parse(readFileSync(BROWSER_AGGREGATE_URL, "utf8")) as Aggregate;
  const hostname = `retention-${randomUUID().replaceAll("-", "")}.example.org`;
  const reportId = randomUUID();
  const runId = randomUUID();
  const text = JSON.stringify(original)
    .replaceAll(original.report.reportId, reportId)
    .replaceAll(original.report.runId, runId)
    .replaceAll(original.report.hostname, hostname);
  return { aggregate: JSON.parse(text) as Aggregate, hostname, reportId, runId };
}

/**
 * Citas con la misma semántica que la función SQL: valores de las claves `evidenceRef` y `evidenceRefs` de todo el
 * informe, salvo el catálogo `evidence`, que define las evidencias y no las cita.
 */
function citedRefs(node: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(node)) node.forEach((item) => citedRefs(item, found));
  else if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "evidenceRef" && typeof value === "string") found.add(value);
      else if (key === "evidenceRefs" && Array.isArray(value)) value.forEach((item) => found.add(String(item)));
      else citedRefs(value, found);
    }
  }
  return found;
}

/**
 * Referencias de evidencia citadas por un hallazgo acreditado y citadas por otra parte del informe. La clase «sin cita»
 * es un identificador que el informe no contiene: la publicación debe rechazarlo.
 */
function classifyEvidence(aggregate: Aggregate): { accredited: string; candidate: string; uncited: string } {
  const accreditedRefs = new Set(aggregate.report.findings.filter((f) => f.status === "accredited").flatMap((f) => f.evidenceRefs));
  const { evidence, ...rest } = aggregate.report;
  const cited = citedRefs(rest);
  const refs = evidence.map((item) => item.evidenceRef);
  const accredited = refs.find((ref) => accreditedRefs.has(ref));
  const candidate = refs.find((ref) => !accreditedRefs.has(ref) && cited.has(ref));
  if (!accredited || !candidate) throw new Error("fixture_evidence_classes_missing");
  return { accredited, candidate, uncited: randomUUID() };
}

describePostgres.sequential("public audit evidence retention PostgreSQL", () => {
  let adminPool: Pool | undefined;
  let workerPool: Pool | undefined;
  let apiPool: Pool | undefined;
  let aggregate: Aggregate;
  let hostname: string;
  let reportId: string;
  let runId: string;
  let refs: { accredited: string; candidate: string; uncited: string };
  let jobId: string;
  let leaseToken: string;

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: runtimeUrl(), max: 1 });
    workerPool = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 2 });
    apiPool = new Pool({ connectionString: runtimeUrl("ds_api", API_PASSWORD), max: 1 });
    ({ aggregate, hostname, reportId, runId } = freshAggregate());
    refs = classifyEvidence(aggregate);
  });

  afterAll(async () => {
    await Promise.all([adminPool?.end(), workerPool?.end(), apiPool?.end()]);
  });

  const retention = () => new PostgresPublicAuditEvidenceRetentionStore(workerPool!);
  const requestedUrl404Context = () => ({
    requestId: randomUUID(),
    targetUrl: `https://${hostname}/privacy`,
    openedTargetUrls: { reject: `https://${hostname}/privacy`, accept_withdraw: `https://${hostname}/privacy` },
  });

  it("claims a job for the aggregate", async () => {
    const admin = adminPool!;
    await admin.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname],
    );
    const queued = await admin.query<{ id: string }>(
      "INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2) RETURNING id",
      [hostname, `https://${hostname}/privacy`],
    );
    jobId = queued.rows[0]!.id;
    const claimed = await new PostgresPublicAuditJobStore(workerPool!).claimNext(60_000);
    expect(claimed).toMatchObject({ jobId });
    leaseToken = claimed!.leaseToken;
  });

  it("rejects evidence that the report does not cite, and commits nothing", async () => {
    await expect(new PostgresPublicAuditV2ReportStore(workerPool!).publishV2UnderLease(
      jobId, leaseToken, aggregate, requestedUrl404Context() as RequestedUrl404Context, [refs.uncited],
    )).rejects.toThrow("public_audit_evidence_not_cited");

    const counts = await adminPool!.query<{ reports: number; retention: number }>(
      `SELECT (SELECT count(*)::integer FROM public.ds_public_audit_reports WHERE id = $1) AS reports,
              (SELECT count(*)::integer FROM public.ds_public_audit_evidence_retention WHERE run_id = $2) AS retention`,
      [reportId, runId],
    );
    expect(counts.rows[0]).toEqual({ reports: 0, retention: 0 });
    const job = await adminPool!.query<{ state: string }>("SELECT state FROM public.ds_public_audit_jobs WHERE id = $1", [jobId]);
    expect(job.rows[0]?.state).toBe("running");
  });

  it("publishes the report and derives each evidence class from the report in the same transaction", async () => {
    await expect(new PostgresPublicAuditV2ReportStore(workerPool!).publishV2UnderLease(
      jobId, leaseToken, aggregate, requestedUrl404Context() as RequestedUrl404Context, [refs.accredited, refs.candidate],
    )).resolves.toBe(reportId);

    const rows = await adminPool!.query<{ evidence_ref: string; clase: string; report_id: string }>(
      "SELECT evidence_ref, clase, report_id FROM public.ds_public_audit_evidence_retention WHERE run_id = $1 ORDER BY evidence_ref",
      [runId],
    );
    const byRef = new Map(rows.rows.map((row) => [row.evidence_ref, row]));
    expect(byRef.get(refs.accredited)).toMatchObject({ clase: "acreditado_publicado", report_id: reportId });
    expect(byRef.get(refs.candidate)).toMatchObject({ clase: "candidato_publicado", report_id: reportId });
    expect(rows.rows).toHaveLength(2);
  });

  it("reads the record through the worker store with ISO instants", async () => {
    const row = await retention().read(runId, refs.candidate);
    expect(row).toMatchObject({ clase: "candidato_publicado", reportId, withdrawnAt: null, holdStatus: null });
    expect(row?.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
    expect(await retention().read(runId, refs.uncited)).toBeNull();
  });

  it("withdraws a published evidence once and rejects a second withdrawal or an unpublished one", async () => {
    await retention().withdraw(runId, refs.candidate);
    const row = await retention().read(runId, refs.candidate);
    expect(row?.withdrawnAt).toMatch(/^\d{4}-\d{2}-\d{2}T/u);
    await expect(retention().withdraw(runId, refs.candidate)).rejects.toThrow("public_audit_evidence_already_withdrawn");
    await expect(retention().withdraw(runId, refs.uncited)).rejects.toThrow("public_audit_evidence_not_published");
  });

  it("places and lifts a legal hold, including on an evidence not yet published", async () => {
    await retention().placeHold(runId, refs.uncited);
    expect(await retention().read(runId, refs.uncited)).toMatchObject({ reportId: null, holdStatus: "active" });
    await expect(retention().placeHold(runId, refs.uncited)).rejects.toThrow("public_audit_evidence_hold_already_recorded");

    await retention().liftHold(runId, refs.uncited, { reason: "revisión de reclamación", legalReviewDate: "2027-06-01" });
    expect(await retention().read(runId, refs.uncited)).toMatchObject({
      holdStatus: "lifted", holdReason: "revisión de reclamación", holdLegalReviewDate: "2027-06-01",
    });
    await expect(retention().liftHold(runId, refs.uncited, { reason: "otra", legalReviewDate: "2027-06-01" }))
      .rejects.toThrow("public_audit_evidence_hold_not_active");
  });

  it("records every audited transition as an immutable event", async () => {
    const events = await adminPool!.query<{ event_type: string; count: number }>(
      `SELECT event_type, count(*)::integer AS count FROM public.ds_public_audit_evidence_retention_events
       WHERE run_id = $1 GROUP BY event_type ORDER BY event_type`,
      [runId],
    );
    expect(events.rows).toEqual([
      { event_type: "hold_lifted", count: 1 },
      { event_type: "hold_placed", count: 1 },
      { event_type: "published", count: 2 },
      { event_type: "withdrawn", count: 1 },
    ]);
    await expect(adminPool!.query("UPDATE public.ds_public_audit_evidence_retention_events SET event_type = 'published' WHERE run_id = $1", [runId]))
      .rejects.toThrow("public_audit_evidence_retention_event_immutable");
  });

  it("keeps the retention table away from the API role", async () => {
    await expect(apiPool!.query("SELECT 1 FROM public.ds_public_audit_evidence_retention")).rejects.toThrow(/permission denied/u);
  });
});
