/**
 * Evidencia de Clarity de extremo a extremo en PostgreSQL (migración 111): publicar con el registro cifrado en la misma
 * transacción, acceso registrado, conservación y purga (detalle 90 días, resumen 365). Datos sintéticos.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "@desarrolloseguro/persistence/postgres-test-safety";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-job-store";
import { PostgresPublicAuditV2ReportStore } from "@desarrolloseguro/persistence/public-audit-v2-report-store";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import { runClarityEvidenceAccess } from "./public-audit-clarity-evidence-access.js";
import { createClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import {
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";
import { buildClarityEvidenceRecord } from "./public-audit-v2-clarity-evidence.js";

const ADMIN_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const describePostgres = isSafePostgresTestTarget(ADMIN_DATABASE_URL, process.env[POSTGRES_TEST_OPT_IN])
  ? describe : describe.skip;

function runtimeUrl(username?: string, password?: string): string {
  const url = new URL(ADMIN_DATABASE_URL!);
  url.pathname = "/development_security_test_runtime";
  if (username !== undefined) url.username = username;
  if (password !== undefined) url.password = password;
  return url.toString();
}

const KEY = randomBytes(32);
const USER = "usuario-ficticio-4471";

/** Informe con dos cargas que intentaron el envío, ensamblado por el camino real del worker. */
function clarityAggregate(
  hostname: string,
  beforeChoiceConnections?: Parameters<typeof assemblePublicAuditBaselineAggregateV2>[0]["beforeChoiceConnections"],
) {
  const observedAt = new Date().toISOString();
  const categories = ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"] as const;
  const load = { requestObserved: true, categories: [...categories] };
  const { run, captureFacts, report } = assemblePublicAuditBaselineAggregateV2({
    capture: {
      analysisId: randomUUID(), runId: randomUUID(), requestId: randomUUID(), requestedHostname: hostname, observedAt,
      dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
      http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
      headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
      browser: annotateBrowserObservationWithRecognition({ observedAt, pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [{
        hostname: "k.clarity.ms", resourceType: "xhr", statusCode: null, outcome: "blocked", hasIdentifierParam: false,
        documentedEndpoint: "clarity_collect", attemptedCategories: [...categories],
      }] } as never, hostname, createDefaultPublicAuditTrackerCatalogV2()),
      browserAfterReject: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true, observedAt },
    } as never,
    reportId: randomUUID(), startedAt: new Date(Date.now() - 1_000).toISOString(), completedAt: new Date().toISOString(),
    createId: randomUUID, clarityBeforeChoice: { version: 1, loads: [load, load], evidence: "stored" },
    ...(beforeChoiceConnections === undefined ? {} : { beforeChoiceConnections }),
  });
  const body = Buffer.from(JSON.stringify({ e: ["0.7.0", 1, 0, 1, "p", USER, "sesion-ficticia"] }));
  const items = ([1, 2] as const).map((loadNumber) => ({ load: loadNumber, sequence: 1, detail: {
    ...buildClarityEvidenceRecord({ url: "https://k.clarity.ms/collect", body, requestedAt: observedAt, elapsedMs: 700 }),
    noticeFirstVisibleMs: null, noticeRelation: "before_notice_visible" as const, browserVersion: "lab",
    trustedInputEvents: 0,
  } }));
  return { run, captureFacts, report,
    sealed: createClarityEvidenceSealer(KEY)({ runId: run.runId, result: "failed" }, items) };
}

describePostgres.sequential("evidencia de Clarity PostgreSQL (migración 111)", () => {
  let admin: Pool;
  let worker: Pool;
  const hostname = `clarity-${randomUUID().replaceAll("-", "")}.example.org`;
  let published: ReturnType<typeof clarityAggregate>;

  beforeAll(async () => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", "desarrollo-seguro-worker-test-only"), max: 2 });
  });
  afterAll(async () => { await Promise.all([admin?.end(), worker?.end()]); });

  async function access(argv: string[], key: Buffer | null = KEY) {
    let output = "";
    const errors: string[] = [];
    const status = await runClarityEvidenceAccess(argv, {
      pool: worker, key, stdout: { write: (chunk) => { output += chunk; } }, stderr: (line) => errors.push(line),
    });
    return { status, output, errors };
  }
  const who = ["--actor", "revisor", "--reason", "revisar el informe"];
  const stored = async (table: "evidence" | "detail") => (await admin.query<{ n: number }>(table === "evidence"
    ? "SELECT count(*)::integer AS n FROM public.ds_public_audit_clarity_evidence WHERE report_id = $1"
    : `SELECT count(*)::integer AS n FROM public.ds_public_audit_clarity_evidence_detail AS d
       JOIN public.ds_public_audit_clarity_evidence AS e USING (evidence_ref) WHERE e.report_id = $1`,
    [published.report.reportId])).rows[0]!.n;
  const purge = (days: number) => admin.query(
    "SELECT public.ds_purge_public_audit_clarity_evidence(now() - make_interval(days => $1))", [days]);
  const age = (days: number) => admin.query(
    "UPDATE public.ds_public_audit_clarity_evidence SET created_at = now() - make_interval(days => $2) WHERE report_id = $1",
    [published.report.reportId, days]);

  it("publica el informe y guarda el registro cifrado en la misma transacción", async () => {
    published = clarityAggregate(hostname);
    await admin.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname]);
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)",
      [hostname, `https://${hostname}/`]);
    const claimed = await new PostgresPublicAuditJobStore(worker).claimNext(60_000);
    const { run, captureFacts, report, sealed } = published;
    const context = { requestId: captureFacts.requestId, targetUrl: `https://${hostname}/`,
      openedTargetUrls: { reject: `https://${hostname}/`, accept_withdraw: `https://${hostname}/` } };
    await expect(new PostgresPublicAuditV2ReportStore(worker).publishV2UnderLease(
      claimed!.jobId, claimed!.leaseToken, { run, captureFacts, report }, context, [], [], sealed))
      .resolves.toBe(report.reportId);
    expect([await stored("evidence"), await stored("detail")]).toEqual([2, 2]);
    const raw = await admin.query<{ ciphertext: Buffer }>("SELECT ciphertext FROM public.ds_public_audit_clarity_evidence_detail");
    expect(raw.rows.every(({ ciphertext }) => !ciphertext.includes("before_notice_visible"))).toBe(true);
  });

  it("el worker no puede leer las tablas directamente", async () => {
    for (const table of ["evidence", "evidence_detail", "evidence_access"]) {
      await expect(worker.query(`SELECT 1 FROM public.ds_public_audit_clarity_${table}`)).rejects.toThrow("permission denied");
    }
  });

  it("lista, entrega el detalle descifrado y registra cada acceso, también el fallido", async () => {
    const list = await access(["list", "--report", published.report.reportId, ...who]);
    expect(list.output.trim().split("\n").map((line) => JSON.parse(line))).toMatchObject([
      { load_number: 1, result: "failed", has_detail: true }, { load_number: 2, result: "failed", has_detail: true },
    ]);
    const ref = published.sealed[0]!.evidenceRef;
    const read = await access(["read", "--ref", ref, ...who]);
    expect(read).toMatchObject({ status: 0, errors: [] });
    expect(JSON.parse(read.output)).toMatchObject({ url: "https://k.clarity.ms/collect", trustedInputEvents: 0 });
    expect(read.output).not.toContain(USER);
    expect((await access(["read", "--ref", randomUUID(), ...who])).errors).toEqual(["public_audit_clarity_evidence_not_found"]);
    expect((await access(["read", "--ref", ref, ...who], null)).errors).toEqual(["public_audit_clarity_evidence_key_unavailable"]);

    const log = await admin.query<{ action: string; found: boolean; database_user: string }>(
      "SELECT action, found, database_user FROM public.ds_public_audit_clarity_evidence_access ORDER BY id DESC LIMIT 3");
    expect(log.rows.map(({ action, found }) => [action, found])).toEqual([["read", false], ["read", true], ["list", true]]);
    expect(log.rows.every(({ database_user }) => database_user === "ds_worker")).toBe(true);
    await expect(admin.query("DELETE FROM public.ds_public_audit_clarity_evidence_access"))
      .rejects.toThrow("public_audit_clarity_evidence_access_immutable");
  });

  it("purga el detalle a los 90 días y el resumen solo cuando su informe ya no existe, salvo conservación", async () => {
    await expect(purge(89)).rejects.toThrow("public_audit_clarity_evidence_retention_window_not_reached");
    const held = published.sealed[0]!.evidenceRef;
    await worker.query("SELECT public.ds_place_public_audit_evidence_hold_v1($1, $2)", [published.run.runId, held]);
    await expect(access(["delete", "--ref", held, ...who])).rejects.toThrow("public_audit_clarity_evidence_held");
    await age(91);
    await purge(90);
    // El informe sigue: hash, resultado y referencia se conservan aunque el detalle ya no esté.
    expect([await stored("evidence"), await stored("detail")]).toEqual([2, 1]);
    const gone = randomUUID();
    await admin.query("UPDATE public.ds_public_audit_clarity_evidence SET report_id = $2 WHERE report_id = $1",
      [published.report.reportId, gone]);
    await purge(90);
    const left = await admin.query<{ evidence_ref: string }>(
      "SELECT evidence_ref FROM public.ds_public_audit_clarity_evidence WHERE report_id = $1", [gone]);
    expect(left.rows.map(({ evidence_ref }) => evidence_ref)).toEqual([held]);
  });

  it("guarda el registro de P6 en la misma transacción que su informe (migración 112)", async () => {
    const host = `conn-${randomUUID().replaceAll("-", "")}.example.org`;
    const load = { stored: [], rows: [{
      hostname: "www.google-analytics.com", party: "third" as const, method: "POST", resourceType: "ping",
      outcome: "blocked" as const, identifiers: ["user" as const], data: [], contentStatus: "decoded" as const, requests: 1,
      providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics" as const,
    }] };
    const { run, captureFacts, report } = clarityAggregate(host, { version: 1, loads: [load, load], evidence: "stored" });
    const items = ([1, 2] as const).map((number) => ({ load: number, sequence: 0, control: "P6" as const,
      detail: { requestedAt: new Date().toISOString(), bodySha256: "b".repeat(64) } }));
    const sealed = createClarityEvidenceSealer(KEY)({ runId: run.runId, result: "failed" }, items);
    await admin.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')", [host]);
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)", [host, `https://${host}/`]);
    const claimed = await new PostgresPublicAuditJobStore(worker).claimNext(60_000);
    await new PostgresPublicAuditV2ReportStore(worker).publishV2UnderLease(claimed!.jobId, claimed!.leaseToken,
      { run, captureFacts, report }, { requestId: captureFacts.requestId, targetUrl: `https://${host}/`,
        openedTargetUrls: { reject: `https://${host}/`, accept_withdraw: `https://${host}/` } }, [], [], sealed);
    const rows = await admin.query<{ control: string; load_number: number }>(
      "SELECT control, load_number FROM public.ds_public_audit_clarity_evidence WHERE report_id = $1 ORDER BY load_number",
      [report.reportId]);
    expect(rows.rows).toEqual([{ control: "P6", load_number: 1 }, { control: "P6", load_number: 2 }]);
  });
});
