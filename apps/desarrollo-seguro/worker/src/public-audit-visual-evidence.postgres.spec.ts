/**
 * Evidencia visual de extremo a extremo en PostgreSQL (migración 105): publicar con las imágenes cifradas en la misma
 * transacción, acceso registrado, conservación y purga a 90 días. Datos sintéticos.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getPublicAuditCausalRuleRefsV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
  parsePublicAuditStoredReportV2,
} from "@desarrolloseguro/core";
import { isSafePostgresTestTarget, POSTGRES_TEST_OPT_IN } from "@desarrolloseguro/persistence/postgres-test-safety";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-job-store";
import { PostgresPublicAuditV2ReportStore } from "@desarrolloseguro/persistence/public-audit-v2-report-store";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import { runVisualEvidenceAccess } from "./public-audit-visual-evidence-access.js";
import { createVisualEvidenceSealer } from "./public-audit-visual-evidence-seal.js";
import { collectVisualEvidence } from "./public-audit-v2-visual-evidence-collect.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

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
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

/** Informe con tope 39 y sus recortes, ensamblado por el camino real del worker. */
function cappedAggregate(hostname: string) {
  const catalog = createPublicAuditTrackerCatalogV2({
    curated: [{
      providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
      hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [], sourceUrl: "https://example.net/docs",
      sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
    }],
    seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
    catalogVersion: "synthetic-catalog-v1",
  });
  const observedAt = new Date().toISOString();
  const browser = annotateBrowserObservationWithRecognition({
    observedAt, pageLoad: "complete",
    cookies: [{ name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" }],
    webStorage: [], thirdPartyRequests: [],
  }, hostname, catalog);
  const load = {
    consentStageCapture: {
      snapshot: {}, controlNodes: [],
      visualEvidence: {
        url: `https://${hostname}/`, capturedAt: observedAt, equivalentLayer: false,
        images: (["bottom", "center"] as const).map((region) => ({ region, jpegBase64: JPEG.toString("base64") })),
      },
    },
  } as never;
  const evidence = collectVisualEvidence([load, load])!;
  const startedAt = new Date(Date.now() - 1_000).toISOString();
  const { run, captureFacts, report } = assemblePublicAuditBaselineAggregateV2({
    capture: {
      analysisId: randomUUID(), runId: randomUUID(), requestId: randomUUID(), requestedHostname: hostname, observedAt,
      dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
      http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
      headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
      browser, browserAfterReject: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true, observedAt },
    } as never,
    reportId: randomUUID(), startedAt, completedAt: new Date().toISOString(), createId: randomUUID,
    consentStage: { status: "applicable", motive: "unexempt_cookies_normal_flow" },
    consentNotice: { version: 1, visible: "no", appearedAfterMs: null, observedMs: 5000, visibleWithoutScrolling: null,
      options: [], trackingOrder: "tracking_without_notice", loadsAgree: true },
    nonExemptCookiesBeforeChoice: true,
    visualAbsenceEvidence: evidence.absence,
  });
  return { run, captureFacts, report, images: createVisualEvidenceSealer(KEY)({ runId: run.runId }, evidence.images) };
}

describePostgres.sequential("evidencia visual PostgreSQL (migración 105)", () => {
  let admin: Pool;
  let worker: Pool;
  const hostname = `visual-${randomUUID().replaceAll("-", "")}.example.org`;
  let published: ReturnType<typeof cappedAggregate>;

  beforeAll(async () => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", "desarrollo-seguro-worker-test-only"), max: 2 });
  });
  afterAll(async () => { await Promise.all([admin?.end(), worker?.end()]); });

  async function access(argv: string[], key: Buffer | null = KEY) {
    const chunks: Buffer[] = [];
    const errors: string[] = [];
    const status = await runVisualEvidenceAccess(argv, {
      pool: worker, key, stdout: { write: (chunk) => chunks.push(Buffer.from(chunk)) }, stderr: (line) => errors.push(line),
    });
    return { status, output: Buffer.concat(chunks), errors };
  }
  const who = ["--actor", "revisor", "--reason", "revisar el informe"];
  const stored = async () => (await admin.query<{ n: number }>(
    "SELECT count(*)::integer AS n FROM public.ds_public_audit_visual_evidence WHERE report_id = $1",
    [published.report.reportId])).rows[0]!.n;
  const purge = (ageDays: number) => admin.query<{ n: number }>(
    "SELECT public.ds_purge_public_audit_visual_evidence(now() - make_interval(days => $1)) AS n", [ageDays]);

  it("publica el informe con tope 39 y guarda las cuatro imágenes cifradas en la misma transacción", async () => {
    published = cappedAggregate(hostname);
    expect(published.report.score).toMatchObject({ appliedCap: { maximum: 39 } });
    await admin.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname]);
    await admin.query("INSERT INTO public.ds_public_audit_jobs(hostname, target_url) VALUES ($1, $2)",
      [hostname, `https://${hostname}/`]);
    const claimed = await new PostgresPublicAuditJobStore(worker).claimNext(60_000);
    const { run, captureFacts, report, images } = published;
    const context = { requestId: captureFacts.requestId, targetUrl: `https://${hostname}/`,
      openedTargetUrls: { reject: `https://${hostname}/`, accept_withdraw: `https://${hostname}/` } };
    const store = new PostgresPublicAuditV2ReportStore(worker);
    await expect(store.publishV2UnderLease(claimed!.jobId, claimed!.leaseToken, { run, captureFacts, report }, context, [],
      images.slice(1))).rejects.toThrow("public_audit_visual_evidence_invalid");
    await expect(store.publishV2UnderLease(claimed!.jobId, claimed!.leaseToken, { run, captureFacts, report }, context, [],
      images)).resolves.toBe(report.reportId);
    expect(await stored()).toBe(4);
    const raw = await admin.query<{ ciphertext: Buffer }>(
      "SELECT ciphertext FROM public.ds_public_audit_visual_evidence WHERE report_id = $1", [report.reportId]);
    expect(raw.rows.every(({ ciphertext }) => !ciphertext.includes(JPEG))).toBe(true);
    const text = await admin.query<{ report_json: unknown }>(
      "SELECT report_json FROM public.ds_public_audit_reports WHERE id = $1", [report.reportId]);
    expect(JSON.stringify(text.rows[0]!.report_json)).not.toContain(JPEG.toString("base64"));
  });

  it("el worker no puede leer las tablas directamente", async () => {
    await expect(worker.query("SELECT 1 FROM public.ds_public_audit_visual_evidence")).rejects.toThrow("permission denied");
    await expect(worker.query("SELECT 1 FROM public.ds_public_audit_visual_evidence_access"))
      .rejects.toThrow("permission denied");
  });

  it("lista, entrega la imagen descifrada y registra cada acceso, también el fallido", async () => {
    const list = await access(["list", "--report", published.report.reportId, ...who]);
    expect(list.status).toBe(0);
    expect(list.output.toString().trim().split("\n")).toHaveLength(4);
    const ref = published.images[0]!.evidenceRef;
    const read = await access(["read", "--ref", ref, ...who]);
    expect(read).toMatchObject({ status: 0, errors: [] });
    expect(read.output).toEqual(JPEG);
    const missing = await access(["read", "--ref", randomUUID(), ...who]);
    expect(missing).toMatchObject({ status: 1, errors: ["public_audit_visual_evidence_not_found"] });
    expect((await access(["read", "--ref", ref, ...who], null)).errors).toEqual(["public_audit_visual_evidence_key_unavailable"]);
    expect((await access(["read", "--ref", ref, "--actor", "revisor"])).errors).toEqual(["public_audit_visual_evidence_usage"]);

    const log = await admin.query<{ action: string; found: boolean; database_user: string }>(
      "SELECT action, found, database_user FROM public.ds_public_audit_visual_evidence_access WHERE actor = 'revisor' ORDER BY id DESC LIMIT 3");
    expect(log.rows.map(({ action, found }) => [action, found])).toEqual([["read", false], ["read", true], ["list", true]]);
    expect(log.rows.every(({ database_user }) => database_user === "ds_worker")).toBe(true);
    await expect(admin.query("DELETE FROM public.ds_public_audit_visual_evidence_access"))
      .rejects.toThrow("public_audit_visual_evidence_access_immutable");
  });

  it("purga a los 90 días salvo conservación activa, y no admite un corte más reciente", async () => {
    await expect(purge(89)).rejects.toThrow("public_audit_visual_evidence_retention_window_not_reached");
    const [held, deleted] = published.images;
    await worker.query("SELECT public.ds_place_public_audit_evidence_hold_v1($1, $2)", [published.run.runId, held!.evidenceRef]);
    await expect(access(["delete", "--ref", held!.evidenceRef, ...who])).rejects.toThrow("public_audit_visual_evidence_held");
    expect((await access(["delete", "--ref", deleted!.evidenceRef, ...who])).status).toBe(0);
    expect(await stored()).toBe(3);
    await purge(90);
    expect(await stored()).toBe(3);
    await admin.query(
      "UPDATE public.ds_public_audit_visual_evidence SET created_at = now() - interval '91 days' WHERE report_id = $1",
      [published.report.reportId]);
    await purge(90);
    expect(await stored()).toBe(1);
  });

  it("el informe con tope 39 se abre aunque las imágenes no estén (copia restaurada sin ellas), y read lo dice", async () => {
    await admin.query("DELETE FROM public.ds_public_audit_visual_evidence WHERE report_id = $1", [published.report.reportId]);
    const api = new Pool({ connectionString: runtimeUrl("ds_api", "desarrollo-seguro-api-test-only"), max: 1 });
    try {
      // El mismo camino de lectura y validación que usa la API.
      const row = (await api.query<{ report_json: unknown; run_json: unknown; capture_facts_json: unknown }>(
        "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [published.report.reportId])).rows[0]!;
      const facts = parsePublicAuditCaptureDeterministicFactsV2(row.capture_facts_json);
      const report = parsePublicAuditStoredReportV2(row.report_json, {
        run: parsePublicAuditRunV2(row.run_json, { facts }),
        causalRuleRefs: getPublicAuditCausalRuleRefsV1("public-audit-fact-grouping-v1"),
      });
      expect(report.score).toMatchObject({ appliedCap: { maximum: 39 } });
      expect(report.visualEvidence?.images.map(({ sha256 }) => sha256))
        .toEqual(published.images.map(({ sha256 }) => sha256));
    } finally {
      await api.end();
    }
    const read = await access(["read", "--ref", published.images[0]!.evidenceRef, ...who]);
    expect(read).toMatchObject({ status: 1, errors: ["public_audit_visual_evidence_not_found"] });
    expect(read.output).toHaveLength(0);
  });

  it("la retención de informes (R1) no toca las imágenes ni depende de ellas: el resumen sale sin ellas y la conservación manda", async () => {
    const reportId = published.report.reportId;
    const [held] = published.images;
    // El caso anterior vació las imágenes (copia restaurada sin ellas): se repone la que tiene conservación activa.
    await admin.query(
      `INSERT INTO public.ds_public_audit_visual_evidence(evidence_ref, run_id, report_id, load_number, region, url, captured_at, sha256, iv, auth_tag, ciphertext, created_at)
       VALUES ($1, $2, $3, 1, 'bottom', 'https://example.org/', now(), repeat('ab', 32), decode(repeat('01', 12), 'hex'), decode(repeat('02', 16), 'hex'), decode('cdcd', 'hex'), now() - interval '95 days')`,
      [held!.evidenceRef, published.run.runId, reportId]);
    // Los informes son inmutables por trigger: solo para envejecer el del ensayo se desactiva dentro de una transacción.
    await admin.query(`BEGIN; ALTER TABLE public.ds_public_audit_reports DISABLE TRIGGER USER;
      UPDATE public.ds_public_audit_reports SET completed_at = now() - interval '95 days',
        report_json = jsonb_set(report_json, '{completedAt}', to_jsonb(now() - interval '95 days')) WHERE id = '${reportId}'::uuid;
      ALTER TABLE public.ds_public_audit_reports ENABLE TRIGGER USER; COMMIT`);
    const summaryCount = async () => (await admin.query<{ n: number }>(
      "SELECT count(*)::integer AS n FROM public.ds_public_audit_report_summaries WHERE report_id = $1", [reportId])).rows[0]!.n;
    const detailCount = async () => (await admin.query<{ n: number }>(
      "SELECT count(*)::integer AS n FROM public.ds_public_audit_reports WHERE id = $1", [reportId])).rows[0]!.n;

    // Con la conservación activa de una imagen, el informe va a su expediente aparte y la imagen sigue donde está.
    await admin.query("SELECT public.ds_purge_expired_reports(now() - interval '91 days')");
    expect(await summaryCount()).toBe(1);
    expect(await detailCount()).toBe(0);
    expect(await stored()).toBe(1);

    // Levantada la conservación, la purga de imágenes borra la que queda: una sola vez y sin consultar el informe.
    await admin.query(
      "UPDATE public.ds_public_audit_evidence_retention SET hold_status = 'lifted', hold_lifted_at = now(), hold_reason = 'caso cerrado', hold_legal_review_date = current_date WHERE run_id = $1 AND evidence_ref = $2",
      [published.run.runId, held!.evidenceRef]);
    expect((await purge(90)).rows[0]!.n).toBe(1);
    expect((await purge(90)).rows[0]!.n).toBe(0);
    expect(await stored()).toBe(0);
    expect(await summaryCount()).toBe(1);
  });
});
