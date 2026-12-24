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

const ANNOTATE =
  "SELECT public.ds_annotate_public_audit_report_rectification_v1($1::uuid, $2::timestamptz, $3, $4, $5) AS annotated_at";
const READ = "SELECT * FROM public.ds_read_public_audit_report_rectifications_v1($1::uuid)";
const ANNOTATE_SIGNATURE = "public.ds_annotate_public_audit_report_rectification_v1(uuid,timestamptz,text,text,text)";
const FINDING_CODE = "analytics_before_choice";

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
    await addFinding();
  }

  // El fixture de persistencia no trae hallazgos y la función de anotación los busca en el informe guardado.
  // Solo en este clúster efímero se añade uno, con los triggers desactivados en una única transacción.
  async function addFinding(): Promise<void> {
    await admin.query(
      `BEGIN;
       SET LOCAL session_replication_role = replica;
       UPDATE public.ds_public_audit_reports
       SET report_json = jsonb_set(report_json, '{findings}', '[{"findingCode":"${FINDING_CODE}"}]')
       WHERE id = '${reportId}';
       COMMIT;`,
    );
  }

  async function reportRow(): Promise<string> {
    const result = await admin.query<{ row: string }>(
      "SELECT row_to_json(reports)::text AS row FROM public.ds_public_audit_reports AS reports WHERE id = $1",
      [reportId],
    );
    return result.rows[0]!.row;
  }

  const reviewedAt = new Date();
  const undetermined = () => [reportId, reviewedAt, "measurement_error", null, null];

  it("reports no mark for a published report", async () => {
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [] });
  });

  it("denies annotating and touching the table to every runtime role", async () => {
    await expect(api.query(ANNOTATE, undetermined())).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query(ANNOTATE, undetermined())).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query(READ, [reportId])).rejects.toMatchObject({ code: "42501" });
    const privileges = await admin.query<{ allowed: boolean }>(
      `SELECT bool_or(
         has_table_privilege(roles.name, 'public.ds_public_audit_report_rectifications', 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
         OR has_function_privilege(roles.name, $1, 'EXECUTE')
       ) AS allowed
       FROM unnest(ARRAY['ds_api', 'ds_worker', 'ds_read']) AS roles(name)`,
      [ANNOTATE_SIGNATURE],
    );
    expect(privileges.rows[0]?.allowed).toBe(false);
  });

  it.each<[string, unknown[], string]>([
    ["a reason outside the list", ["texto libre", null, null], "public_audit_rectification_reason_invalid"],
    ["a missing reason", [null, null, null], "public_audit_rectification_reason_invalid"],
    ["an element kind outside the list", ["wording_error", "texto libre", null], "public_audit_rectification_element_invalid"],
    ["a finding that is not in the report", ["wording_error", "finding", "tls_certificate_expired"], "public_audit_rectification_element_invalid"],
    ["a finding element without code", ["wording_error", "finding", null], "public_audit_rectification_element_invalid"],
    ["a score element with a code", ["wording_error", "score", FINDING_CODE], "public_audit_rectification_element_invalid"],
    ["a code without element kind", ["wording_error", null, FINDING_CODE], "public_audit_rectification_element_invalid"],
  ])("rejects %s", async (_case, values, error) => {
    await expect(owner.query(ANNOTATE, [reportId, reviewedAt, ...values])).rejects.toThrow(error);
  });

  it.each([
    ["a missing review date", null],
    ["a review date in the future", new Date(Date.now() + 86_400_000)],
    ["a review date before the report", new Date("2000-01-01T00:00:00.000Z")],
  ])("rejects %s", async (_case, date) => {
    await expect(owner.query(ANNOTATE, [reportId, date, "wording_error", null, null]))
      .rejects.toThrow("public_audit_rectification_review_date_invalid");
  });

  it("rejects an unknown report", async () => {
    await expect(owner.query(ANNOTATE, [randomUUID(), reviewedAt, "wording_error", null, null]))
      .rejects.toThrow("public_audit_rectification_report_unavailable");
  });

  it("keeps a history with date, reason and reviewed version and leaves the report untouched", async () => {
    const before = await reportRow();
    const first = await owner.query<{ annotated_at: Date }>(ANNOTATE, undetermined());
    const repeated = await owner.query<{ annotated_at: Date }>(ANNOTATE, undetermined());
    await owner.query(ANNOTATE, [reportId, reviewedAt, "catalog_false_positive", "finding", FINDING_CODE]);

    expect(repeated.rows[0]?.annotated_at).toEqual(first.rows[0]?.annotated_at);
    expect(await reportRow()).toBe(before);
    const history = await admin.query(
      `SELECT marks.reason, marks.element_kind, marks.finding_code, marks.annotated_by, marks.reviewed_at,
         marks.reviewed_rules_version = reports.report_json->>'deterministicRulesVersion' AS rules_match,
         marks.reviewed_report_sha256 = encode(sha256(convert_to(reports.report_json::text, 'UTF8')), 'hex') AS digest_match
       FROM public.ds_public_audit_report_rectifications AS marks
       JOIN public.ds_public_audit_reports AS reports ON reports.id = marks.report_id
       WHERE marks.report_id = $1 ORDER BY marks.annotated_at`,
      [reportId],
    );
    const common = { annotated_by: "ds_migrator", reviewed_at: reviewedAt, rules_match: true, digest_match: true };
    expect(history.rows).toEqual([
      { ...common, reason: "measurement_error", element_kind: null, finding_code: null },
      { ...common, reason: "catalog_false_positive", element_kind: "finding", finding_code: FINDING_CODE },
    ]);
    const published = await api.query(READ, [reportId]);
    expect(published.rows).toEqual([
      { reviewed_at: reviewedAt, element_kind: "finding", finding_code: FINDING_CODE },
      { reviewed_at: reviewedAt, element_kind: null, finding_code: null },
    ]);
  });

  it.each([
    ["finding_classification", FINDING_CODE],
    ["score", null],
  ])("accepts a %s element", async (kind, findingCode) => {
    await owner.query(ANNOTATE, [reportId, reviewedAt, "wording_error", kind, findingCode]);
    const published = await api.query(READ, [reportId]);
    expect(published.rows).toContainEqual({ reviewed_at: reviewedAt, element_kind: kind, finding_code: findingCode });
  });

  it("does not let a mark be edited", async () => {
    await expect(admin.query(
      "UPDATE public.ds_public_audit_report_rectifications SET reason = 'wording_error' WHERE report_id = $1",
      [reportId],
    )).rejects.toThrow("immutable");
  });

  it("hides the marks of an opted-out domain", async () => {
    await admin.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1", [hostname]);
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [] });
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
