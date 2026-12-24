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
  "SELECT public.ds_annotate_public_audit_report_rectification_v1($1::uuid, $2::uuid, $3::timestamptz, $4, $5, $6, $7) AS annotated_at";
const READ = "SELECT * FROM public.ds_read_public_audit_report_rectifications_v1($1::uuid)";
const ANNOTATE_SIGNATURE = "public.ds_annotate_public_audit_report_rectification_v1(uuid,uuid,timestamptz,text,text,text,text)";
const FINDING_CODE = "analytics_before_choice";
const APPROVER = "revisor-juridico";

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
  const newReportId = randomUUID();
  const otherHostReportId = randomUUID();

  beforeAll(async () => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    owner = new Pool({ connectionString: runtimeUrl("ds_migrator", MIGRATOR_PASSWORD), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 1 });
    api = new Pool({ connectionString: runtimeUrl("ds_api", API_PASSWORD), max: 1 });
    await publishReport(hostname, reportId);
    await publishReport(hostname, newReportId);
    await publishReport(`other-${hostname}`, otherHostReportId);
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), owner?.end(), worker?.end(), api?.end()]);
  });

  async function publishReport(host: string, id: string): Promise<void> {
    const runId = randomUUID();
    const requestId = randomUUID();
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1') ON CONFLICT (hostname) DO NOTHING`,
      [host],
    );
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)", [
      host,
      `https://${host}/privacy`,
    ]);
    const claimed = await new PostgresPublicAuditJobStore(worker).claimNext(60_000);
    expect(claimed).toMatchObject({ hostname: host });
    await new PostgresPublicAuditV2ReportStore(worker).publishV2UnderLease(
      claimed!.jobId,
      claimed!.leaseToken,
      publicAuditV2PersistenceFixture({ reportId: id, runId, requestId, analysisId: randomUUID(), hostname: host }),
      {
        requestId,
        targetUrl: `https://${host}/privacy`,
        openedTargetUrls: {
          reject: `https://${host}/privacy`,
          accept_withdraw: `https://${host}/privacy`,
        },
      },
      [],
    );
    await addFinding(id);
  }

  // El fixture de persistencia no trae hallazgos y la función de anotación los busca en el informe guardado.
  // Solo en este clúster efímero se añade uno, con los triggers desactivados en una única transacción.
  async function addFinding(id: string): Promise<void> {
    await admin.query(
      `BEGIN;
       SET LOCAL session_replication_role = replica;
       UPDATE public.ds_public_audit_reports
       SET report_json = jsonb_set(report_json, '{findings}', '[{"findingCode":"${FINDING_CODE}"}]')
       WHERE id = '${id}';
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

  async function digest(id: string): Promise<{ sha256: string; rules: string }> {
    const result = await admin.query<{ sha256: string; rules: string }>(
      `SELECT encode(sha256(convert_to(report_json::text, 'UTF8')), 'hex') AS sha256,
         report_json->>'deterministicRulesVersion' AS rules
       FROM public.ds_public_audit_reports WHERE id = $1`,
      [id],
    );
    return result.rows[0]!;
  }

  const reviewedAt = new Date();
  type Mark = {
    previous?: string; next?: string | null; date?: Date | null; reason?: string | null;
    kind?: string | null; code?: string | null; approver?: string | null;
  };
  const args = (mark: Mark = {}): unknown[] => {
    const full = {
      previous: reportId, next: null, date: reviewedAt, reason: "measurement_error",
      kind: null, code: null, approver: APPROVER, ...mark,
    };
    return [full.previous, full.next, full.date, full.reason, full.kind, full.code, full.approver];
  };

  it("reports no mark for a published report", async () => {
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [] });
  });

  it("denies annotating and touching the table to every runtime role", async () => {
    await expect(api.query(ANNOTATE, args())).rejects.toMatchObject({ code: "42501" });
    await expect(worker.query(ANNOTATE, args())).rejects.toMatchObject({ code: "42501" });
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

  it.each<[string, Mark, string]>([
    ["a reason outside the list", { reason: "texto libre" }, "reason_invalid"],
    ["a missing reason", { reason: null }, "reason_invalid"],
    ["an element kind outside the list", { kind: "texto libre" }, "element_invalid"],
    ["a finding that is not in the report", { kind: "finding", code: "tls_certificate_expired" }, "element_invalid"],
    ["a finding element without code", { kind: "finding" }, "element_invalid"],
    ["a score element with a code", { kind: "score", code: FINDING_CODE }, "element_invalid"],
    ["a code without element kind", { code: FINDING_CODE }, "element_invalid"],
    ["a missing approver", { approver: null }, "approver_invalid"],
    ["an approver with free text", { approver: "persona@example.org" }, "approver_invalid"],
    ["a missing review date", { date: null }, "review_date_invalid"],
    ["a review date in the future", { date: new Date(Date.now() + 86_400_000) }, "review_date_invalid"],
    ["a review date before the report", { date: new Date("2000-01-01T00:00:00.000Z") }, "review_date_invalid"],
    ["an unknown report", { previous: randomUUID() }, "report_unavailable"],
    ["a new version that does not exist", { next: randomUUID() }, "new_report_invalid"],
    ["the same report as new version", { next: reportId }, "new_report_invalid"],
    ["a new version of another host", { next: otherHostReportId }, "new_report_invalid"],
    ["an older report as new version", { previous: newReportId, next: reportId }, "new_report_invalid"],
  ])("rejects %s", async (_case, mark, error) => {
    await expect(owner.query(ANNOTATE, args(mark))).rejects.toThrow(`public_audit_rectification_${error}`);
  });

  it("keeps both versions with their hashes, date, reason, element and approver and leaves the report untouched", async () => {
    const before = await reportRow();
    const first = await owner.query<{ annotated_at: Date }>(ANNOTATE, args());
    const repeated = await owner.query<{ annotated_at: Date }>(ANNOTATE, args());
    await owner.query(ANNOTATE, args({
      next: newReportId, reason: "catalog_false_positive", kind: "finding", code: FINDING_CODE,
    }));

    expect(repeated.rows[0]?.annotated_at).toEqual(first.rows[0]?.annotated_at);
    expect(await reportRow()).toBe(before);
    const previous = await digest(reportId);
    const next = await digest(newReportId);
    const history = await admin.query(
      `SELECT previous_report_id, previous_report_sha256, previous_rules_version, new_report_id, new_report_sha256,
         new_rules_version, reviewed_at, reason, element_kind, finding_code, approver, annotated_by
       FROM public.ds_public_audit_report_rectifications WHERE previous_report_id = $1 ORDER BY annotated_at`,
      [reportId],
    );
    const common = {
      previous_report_id: reportId, previous_report_sha256: previous.sha256, previous_rules_version: previous.rules,
      reviewed_at: reviewedAt, approver: APPROVER, annotated_by: "ds_migrator",
    };
    expect(history.rows).toEqual([
      { ...common, new_report_id: null, new_report_sha256: null, new_rules_version: null,
        reason: "measurement_error", element_kind: null, finding_code: null },
      { ...common, new_report_id: newReportId, new_report_sha256: next.sha256, new_rules_version: next.rules,
        reason: "catalog_false_positive", element_kind: "finding", finding_code: FINDING_CODE },
    ]);
    const published = await api.query(READ, [reportId]);
    expect(published.rows).toEqual([
      { reviewed_at: reviewedAt, element_kind: "finding", finding_code: FINDING_CODE, site_change: false },
      { reviewed_at: reviewedAt, element_kind: null, finding_code: null, site_change: false },
    ]);
  });

  it.each([
    ["finding_classification", FINDING_CODE],
    ["score", null],
  ])("accepts a %s element", async (kind, code) => {
    await owner.query(ANNOTATE, args({ reason: "wording_error", kind, code }));
    const published = await api.query(READ, [reportId]);
    expect(published.rows).toContainEqual({ reviewed_at: reviewedAt, element_kind: kind, finding_code: code, site_change: false });
  });

  it("publishes a later change of the site apart, without naming an element", async () => {
    await owner.query(ANNOTATE, args({
      next: newReportId, reason: "site_change", kind: "finding", code: FINDING_CODE,
    }));
    const published = await api.query(READ, [reportId]);
    expect(published.rows).toContainEqual({ reviewed_at: reviewedAt, element_kind: null, finding_code: null, site_change: true });
  });

  it("does not let a mark be edited, truncated or deleted before five years", async () => {
    await expect(admin.query(
      "UPDATE public.ds_public_audit_report_rectifications SET reason = 'wording_error' WHERE previous_report_id = $1",
      [reportId],
    )).rejects.toThrow("immutable");
    await expect(owner.query(
      "DELETE FROM public.ds_public_audit_report_rectifications WHERE previous_report_id = $1",
      [reportId],
    )).rejects.toThrow("public_audit_rectification_retention_active");
    await expect(owner.query("TRUNCATE public.ds_public_audit_report_rectifications"))
      .rejects.toThrow("public_audit_rectification_retention_active");
  });

  it("hides the marks of an opted-out domain", async () => {
    await admin.query("UPDATE public.ds_domains SET opted_out_at = now() WHERE hostname = $1", [hostname]);
    await expect(api.query(READ, [reportId])).resolves.toMatchObject({ rows: [] });
    await admin.query("UPDATE public.ds_domains SET opted_out_at = NULL WHERE hostname = $1", [hostname]);
  });

  it("keeps the history when the reports are deleted", async () => {
    const count = () => admin.query<{ count: number }>(
      "SELECT count(*)::integer AS count FROM public.ds_public_audit_report_rectifications WHERE previous_report_id = $1",
      [reportId],
    ).then((result) => result.rows[0]!.count);
    const before = await count();
    // El trabajo que publicó cada informe lo referencia; se retira primero (la purga de R1 lo desvincula sola).
    await admin.query("DELETE FROM public.ds_public_audit_jobs WHERE report_id = ANY($1)", [[reportId, newReportId]]);
    await owner.query("DELETE FROM public.ds_public_audit_reports WHERE id = ANY($1)", [[reportId, newReportId]]);

    expect(before).toBeGreaterThan(0);
    expect(await count()).toBe(before);
  });
});
