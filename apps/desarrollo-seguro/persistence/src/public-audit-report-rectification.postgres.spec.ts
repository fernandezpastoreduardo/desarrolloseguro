import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publicAuditV2PersistenceFixture } from "./public-audit-v2-persistence-fixture.js";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "./postgres-test-safety.js";
import { PostgresPublicAuditJobStore } from "./public-audit-job-store.js";
import { PostgresPublicAuditV2ReportStore } from "./public-audit-v2-report-store.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe
  : describe.skip;
const WORKER_PASSWORD = "desarrollo-seguro-worker-test-only";
const API_PASSWORD = "desarrollo-seguro-api-test-only";
const MIGRATOR_PASSWORD = "development-security-migrator-test-only";

const ANNOTATE = "SELECT public.ds_annotate_public_audit_report_rectification_v1($1::uuid) AS annotated_at";
const READ = "SELECT public.ds_read_public_audit_report_rectification_v1($1::uuid) AS annotated_at";

function runtimeUrl(username?: string, password?: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  if (username !== undefined) url.username = username;
  if (password !== undefined) url.password = password;
  return url.toString();
}

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-finding-rectification-procedure.md
// («Marca de rectificación en el informe»).
describePostgres.sequential("public audit report rectification PostgreSQL", () => {
  let admin: Pool;
  let owner: Pool;
  let worker: Pool;
  let api: Pool;
  const hostname = `rectified-${randomUUID().replaceAll("-", "")}.example.org`;
  const reportId = randomUUID();

  beforeAll(async () => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    owner = new Pool({ connectionString: runtimeUrl("ds_migrator", MIGRATOR_PASSWORD), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 1 });
    api = new Pool({ connectionString: runtimeUrl("ds_api", API_PASSWORD), max: 1 });
    await publishReport();
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), owner?.end(), worker?.end(), api?.end()]);
  });

  async function publishReport(): Promise<void> {
    const runId = randomUUID();
    const requestId = randomUUID();
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1')`,
      [hostname],
    );
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)", [
      hostname,
      `https://${hostname}/privacy`,
    ]);
    const claimed = await new PostgresPublicAuditJobStore(worker).claimNext(60_000);
    expect(claimed).toMatchObject({ hostname });
    await new PostgresPublicAuditV2ReportStore(worker).publishV2UnderLease(
      claimed!.jobId,
      claimed!.leaseToken,
      publicAuditV2PersistenceFixture({ reportId, runId, requestId, analysisId: randomUUID(), hostname }),
      {
        requestId,
        targetUrl: `https://${hostname}/privacy`,
        openedTargetUrls: {
          reject: `https://${hostname}/privacy`,
          accept_withdraw: `https://${hostname}/privacy`,
        },
      },
      [],
    );
  }

  async function reportRow(): Promise<string> {
    const result = await admin.query<{ row: string }>(
      "SELECT row_to_json(reports)::text AS row FROM public.ds_public_audit_reports AS reports WHERE id = $1",
      [reportId],
    );
    return result.rows[0]!.row;
  }

  it("reports no mark for a published report", async () => {
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [{ annotated_at: null }] });
  });

  it("denies annotating and touching the table to every runtime role", async () => {
    await expect(api.query(ANNOTATE, [reportId])).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query(ANNOTATE, [reportId])).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query(READ, [reportId])).rejects.toMatchObject({ code: "42501" });
    const privileges = await admin.query<{ allowed: boolean }>(
      `SELECT bool_or(
         has_table_privilege(roles.name, 'public.ds_public_audit_report_rectifications', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
         OR has_function_privilege(roles.name, 'public.ds_annotate_public_audit_report_rectification_v1(uuid)', 'EXECUTE')
       ) AS allowed
       FROM unnest(ARRAY['ds_api', 'ds_worker', 'ds_read']) AS roles(name)`,
    );
    expect(privileges.rows[0]?.allowed).toBe(false);
  });

  it("annotates once, records the session role and leaves the report untouched", async () => {
    const before = await reportRow();
    const first = await owner.query<{ annotated_at: Date }>(ANNOTATE, [reportId]);
    const second = await owner.query<{ annotated_at: Date }>(ANNOTATE, [reportId]);

    expect(first.rows[0]?.annotated_at).toBeInstanceOf(Date);
    expect(second.rows[0]?.annotated_at).toEqual(first.rows[0]?.annotated_at);
    expect(await reportRow()).toBe(before);
    const mark = await admin.query(
      "SELECT annotated_by FROM public.ds_public_audit_report_rectifications WHERE report_id = $1",
      [reportId],
    );
    expect(mark.rows).toEqual([{ annotated_by: "ds_migrator" }]);
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({
      rows: [{ annotated_at: first.rows[0]?.annotated_at }],
    });
  });

  it("rejects an unknown report", async () => {
    await expect(owner.query(ANNOTATE, [randomUUID()]))
      .rejects.toThrow("public_audit_rectification_report_unavailable");
  });

  it("does not let the mark be edited", async () => {
    await expect(admin.query(
      "UPDATE public.ds_public_audit_report_rectifications SET annotated_at = now() WHERE report_id = $1",
      [reportId],
    )).rejects.toThrow("immutable");
  });

  it("hides the mark of an opted-out domain", async () => {
    await admin.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1", [hostname]);
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [{ annotated_at: null }] });
    await admin.query("UPDATE public.ds_domains SET opted_out_at = NULL WHERE hostname = $1", [hostname]);
  });

  it("drops the mark together with a deleted report", async () => {
    // El trabajo que publicó el informe lo referencia; se retira primero para aislar la cascada de la marca.
    await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE report_id = $1", [reportId]);
    await owner.query("DELETE FROM public.ds_public_audit_reports WHERE id = $1", [reportId]);
    const marks = await admin.query(
      "SELECT report_id FROM public.ds_public_audit_report_rectifications WHERE report_id = $1",
      [reportId],
    );
    expect(marks.rows).toEqual([]);
  });
});
