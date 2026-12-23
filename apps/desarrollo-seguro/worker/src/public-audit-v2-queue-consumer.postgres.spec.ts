import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-job-store";
import { publicAuditV2PersistenceFixture } from "@desarrolloseguro/persistence/public-audit-v2-persistence-fixture";
import { createPublicAuditV2QueueConsumer } from "./public-audit-v2-queue-consumer.js";
import { createPublicAuditV2TransportProcessor } from "./public-audit-v2-transport-processor.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";
import { withNetworkPhases } from "./public-audit-v2-network-runner-fixtures.js";

/**
 * Real roles over PostgreSQL: `ds_api` admits and reads, the consumer runs as `ds_worker`. The
 * synthetic processor exists only here; production has no processor registered yet.
 */
const ADMIN_URL = process.env.DS_TEST_DATABASE_URL;
const RUNTIME_DATABASE = "development_security_test_runtime";
const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const ENABLED = process.env.DS_TEST_POSTGRES_ISOLATED === "1" && isLoopback(ADMIN_URL);
const describePostgres = ENABLED ? describe : describe.skip;

function isLoopback(url: string | undefined): boolean {
  try {
    return url !== undefined && LOOPBACK.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

function runtimePool(user?: string, password?: string): Pool {
  const url = new URL(ADMIN_URL as string);
  if (user !== undefined) url.username = user;
  if (password !== undefined) url.password = password;
  url.pathname = `/${RUNTIME_DATABASE}`;
  url.search = "";
  return new Pool({ connectionString: url.toString(), max: 4 });
}

const prefix = randomBytes(3).toString("hex");
const host = (kind: string) => `${kind}-${prefix}-${randomBytes(3).toString("hex")}.example.net`;

type JobRow = { state: string; public_error_code: string | null; report_id: string | null; progress_json: unknown };

describePostgres.sequential("public audit V2 queue consumer over PostgreSQL", () => {
  let admin: Pool;
  let api: Pool;
  let worker: Pool;
  const controller = new AbortController();
  let running: Promise<void>;
  const seen: PublicAuditProcessorClaimV2[] = [];

  /** The production V2-3 processor over a stubbed isolated run (the coordinator is not available locally). */
  const transportChecks = [
    { controlId: "DS-DNS-01", evidence: { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 } },
    { controlId: "DS-TLS-01", evidence: { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true } },
    { controlId: "DS-HTTP-01", evidence: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" } },
    { controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  ];
  const realProcessor = createPublicAuditV2TransportProcessor({
    runner: { execute: withNetworkPhases(async () => ({ checks: transportChecks as never })) },
    onProgress: () => undefined,
  });

  const expiredCertificateProcessor = createPublicAuditV2TransportProcessor({
    runner: {
      execute: withNetworkPhases(async () => ({
        checks: transportChecks.map((check) =>
          check.controlId === "DS-TLS-01" ? { ...check, evidence: { certificateFailureReason: "expired" } } : check) as never,
      })),
    },
    onProgress: () => undefined,
  });

  const serverErrorProcessor = createPublicAuditV2TransportProcessor({
    runner: {
      execute: withNetworkPhases(async () => ({
        checks: [
          ...transportChecks.filter((check) => check.controlId !== "DS-HTTP-01"),
          { controlId: "DS-HTTP-01", method: "HEAD", evidence: { statusCode: 503, redirectedToHttps: true, finalScheme: "https" } },
          { controlId: "DS-HTTP-01", method: "GET", evidence: { statusCode: 503, redirectedToHttps: true, finalScheme: "https" } },
        ] as never,
      })),
    },
    onProgress: () => undefined,
  });

  const nonPublicDnsProcessor = createPublicAuditV2TransportProcessor({
    runner: {
      execute: withNetworkPhases(async () => ({
        checks: transportChecks.map((check) =>
          check.controlId === "DS-DNS-01" ? { ...check, evidence: { addressClass: "reserved", aRecordCount: 1, aaaaRecordCount: 0 } } : check) as never,
      })),
    },
    onProgress: () => undefined,
  });

  /** Browser processor over the production tracker catalog; the observation runner is synthetic. */
  let browserProcessor!: ReturnType<typeof createPublicAuditV2BrowserProcessor>;

  /** Behaviour is keyed by hostname so jobs left by other suites are processed harmlessly. */
  function execute(claim: PublicAuditProcessorClaimV2): Promise<PublicAuditProcessorResultV2> {
    seen.push(claim);
    if (claim.hostname.startsWith("realbrowser-")) return browserProcessor.execute(claim, new AbortController().signal);
    if (claim.hostname.startsWith("realdns-")) return nonPublicDnsProcessor.execute(claim, new AbortController().signal);
    if (claim.hostname.startsWith("real5xx-")) return serverErrorProcessor.execute(claim, new AbortController().signal);
    if (claim.hostname.startsWith("realtls-")) return expiredCertificateProcessor.execute(claim, new AbortController().signal);
    if (claim.hostname.startsWith("real-")) return realProcessor.execute(claim, new AbortController().signal);
    const analysisId = claim.analysisId;
    if (claim.hostname.startsWith("fail-")) {
      return Promise.resolve({ outcome: "failed", analysisId, failureCode: "capture_failed", stage: "capture" });
    }
    const reportId = randomUUID();
    const runId = randomUUID();
    const requestId = randomUUID();
    const aggregate = publicAuditV2PersistenceFixture({ reportId, runId, requestId, analysisId, hostname: claim.hostname });
    const requestedUrl404Context = {
      requestId,
      targetUrl: claim.targetUrl,
      openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
    };
    const published = claim.hostname.startsWith("bad-") ? { ...aggregate, report: { broken: true } } : aggregate;
    return Promise.resolve({
      outcome: "ready_for_persistence", analysisId, runId, requestId, reportId,
      run: published.run as Record<string, unknown>,
      captureFacts: published.captureFacts as Record<string, unknown>,
      report: published.report,
      requestedUrl404Context,
    });
  }

  beforeAll(() => {
    browserProcessor = createPublicAuditV2BrowserProcessor({
      runner: { execute: withNetworkPhases(async () => ({ checks: transportChecks as never })) },
      observeBeforeChoice: async () => ({
        status: "observed", failureCode: null, requestedHostname: "example.org",
        pageLoad: "complete", pendingRequestCount: 0, observedAt: "2026-12-16T10:00:04.000Z",
        // Microsoft Clarity is a verified curated heatmap provider: its cookie is a legal violation before any choice.
        cookies: [{ name: "_clck", domain: "clarity.ms", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" }],
        webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
      }),
      catalog: createDefaultPublicAuditTrackerCatalogV2(),
      onProgress: () => undefined,
    });
    admin = runtimePool();
    api = runtimePool("ds_api", "desarrollo-seguro-api-test-only");
    worker = runtimePool("ds_worker", "desarrollo-seguro-worker-test-only");
    const consumer = createPublicAuditV2QueueConsumer({ DS_PUBLIC_AUDIT_V2_WORKER_ENABLED: "true" }, {
      pool: worker,
      createProcessor: () => ({ execute: (claim) => execute(claim as PublicAuditProcessorClaimV2) }),
      loopOptions: { idleDelayMs: 20, errorDelayMs: 20 },
      recovery: { intervalMs: 100 },
    })!;
    running = consumer.run(controller.signal);
  });

  afterAll(async () => {
    controller.abort();
    await running;
    await Promise.all([admin?.end(), api?.end(), worker?.end()]);
  });

  /** The admission suite may leave the queue full; wait until the consumer drains it. */
  async function enqueue(hostname: string): Promise<string> {
    let jobId: string | null = null;
    await expect.poll(async () => {
      const result = await api.query<{ outcome: string; job_id: string | null }>(
        "SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", [hostname, `https://${hostname}/`]);
      jobId = result.rows[0]!.job_id;
      return result.rows[0]!.outcome;
    }, { timeout: 20_000, interval: 100 }).not.toBe("capacity_reached");
    return jobId!;
  }

  async function readJob(hostname: string, jobId: string): Promise<JobRow> {
    const result = await api.query<JobRow>("SELECT * FROM public.ds_read_public_audit_job($1, $2)", [hostname, jobId]);
    return result.rows[0]!;
  }

  async function settled(hostname: string, jobId: string): Promise<JobRow> {
    let last!: JobRow;
    await expect.poll(async () => (last = await readJob(hostname, jobId)).state, { timeout: 20_000, interval: 50 })
      .toMatch(/^(complete|incomplete|failed)$/u);
    return last;
  }

  it("takes a job admitted by ds_api to complete and serves the report through ds_api", async () => {
    const hostname = host("ok");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "complete", public_error_code: null });
    expect(job.report_id).toMatch(/^[0-9a-f-]{36}$/u);
    const report = await api.query<{ report_id: string; hostname: string }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    expect(report.rows[0]).toMatchObject({ report_id: job.report_id, hostname });
    expect(seen.filter((claim) => claim.jobId === jobId)).toHaveLength(1);
  });

  it("publishes the V2-3 processor's incomplete network report and serves it through ds_api", async () => {
    const hostname = host("real");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "incomplete", public_error_code: null });
    const report = await api.query<{ report_id: string; report_json: { status: string; score: { state: string }; finalHostname: string } }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    expect(report.rows[0]!.report_json).toMatchObject({ status: "incomplete", score: { state: "not_evaluable" }, finalHostname: hostname });
  });

  it("publishes the absent-header finding and serves it through ds_api", async () => {
    const hostname = host("real");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    const report = await api.query<{ report_json: { findings: Array<Record<string, unknown>> } }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    const { findings } = report.rows[0]!.report_json;
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ findingCode: "security_header_csp_absent", classification: "technical", status: "accredited", severity: "moderate" });
  });

  it("publishes the accredited technical finding of an expired certificate and serves it through ds_api", async () => {
    const hostname = host("realtls");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "incomplete", public_error_code: null });
    const report = await api.query<{ report_json: { status: string; score: { state: string }; findings: Array<Record<string, unknown>> } }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    const json = report.rows[0]!.report_json;
    expect(json).toMatchObject({ status: "incomplete", score: { state: "not_evaluable" } });
    expect(json.findings.map(({ findingCode }) => findingCode).sort()).toEqual(["security_header_csp_absent", "tls_certificate_expired"]);
    expect(json.findings.find(({ findingCode }) => findingCode === "tls_certificate_expired")).toMatchObject({ findingCode: "tls_certificate_expired", classification: "technical", status: "accredited", severity: "grave" });
  });

  it("publishes the confirmed 5xx finding and serves it through ds_api", async () => {
    const hostname = host("real5xx");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "incomplete", public_error_code: null });
    const report = await api.query<{ report_json: { findings: Array<Record<string, unknown>> } }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    expect(report.rows[0]!.report_json.findings.map(({ findingCode }) => findingCode)).toContain("http_server_error");
  });

  it("publishes the browser-observed legal violation with its consequence and serves it through ds_api", async () => {
    const hostname = host("realbrowser");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "incomplete", public_error_code: null });
    const report = await api.query<{ report_json: {
      status: string; summaryCode: string; score: { state: string };
      findings: Array<Record<string, unknown>>; legalConsequences: unknown[]; sources: Array<{ sourceRef: string }>;
    } }>("SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    const json = report.rows[0]!.report_json;
    expect(json).toMatchObject({ status: "incomplete", summaryCode: "confirmed_legal_violation", score: { state: "not_evaluable" } });
    expect(json.findings.filter(({ classification }) => classification === "legal")).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_before_choice", status: "accredited", severity: "grave", sourceRefs: ["es-lssi"],
    })]);
    expect(json.legalConsequences).toHaveLength(1);
    expect(json.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
  });

  it("publishes the non-public DNS finding and serves it through ds_api", async () => {
    const hostname = host("realdns");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "incomplete", public_error_code: null });
    const report = await api.query<{ report_json: { findings: Array<Record<string, unknown>> } }>(
      "SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [job.report_id]);
    expect(report.rows[0]!.report_json.findings.map(({ findingCode }) => findingCode)).toContain("dns_no_public_address");
  });

  it("ends failed with the closed code and publishes no report when the processor fails", async () => {
    const hostname = host("fail");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "failed", public_error_code: "capture_failed", report_id: null });
    const reports = await admin.query("SELECT 1 FROM public.ds_public_audit_reports WHERE hostname = $1", [hostname]);
    expect(reports.rowCount).toBe(0);
  });

  it("does not publish an invalid aggregate and fails the job", async () => {
    const hostname = host("bad");
    const jobId = await enqueue(hostname);
    const job = await settled(hostname, jobId);
    expect(job.state).toBe("failed");
    expect(job.public_error_code).toMatch(/^(report_validation_failed|persistence_failed)$/u);
    expect(job.report_id).toBeNull();
    const reports = await admin.query("SELECT 1 FROM public.ds_public_audit_reports WHERE hostname = $1", [hostname]);
    expect(reports.rowCount).toBe(0);
  });

  it("closes a publication the store rejects with persistence_failed after a single attempt", async () => {
    const hostname = host("pubfail");
    await admin.query(`CREATE FUNCTION public.ds_test_reject_report() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'synthetic_report_store_failure'; END; $$`);
    try {
      // The name is generated by this file from fixed characters and hex.
      await admin.query(`CREATE TRIGGER ds_test_reject_report BEFORE INSERT ON public.ds_public_audit_reports
        FOR EACH ROW WHEN (NEW.hostname = '${hostname}') EXECUTE FUNCTION public.ds_test_reject_report()`);
      const jobId = await enqueue(hostname);
      const job = await settled(hostname, jobId);
      expect(job).toMatchObject({ state: "failed", public_error_code: "persistence_failed", report_id: null });
      expect(await attemptsOf(jobId)).toBe(1);
      expect(seen.filter((claim) => claim.jobId === jobId)).toHaveLength(1);
    } finally {
      await admin.query("DROP TRIGGER IF EXISTS ds_test_reject_report ON public.ds_public_audit_reports");
      await admin.query("DROP FUNCTION IF EXISTS public.ds_test_reject_report()");
    }
  });

  /** A crashed worker: a running job whose lease expired, inserted directly because the loop is live. */
  async function insertExpiredLease(hostname: string, attempts: number): Promise<string> {
    await admin.query(
      "INSERT INTO public.ds_domains(hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'domain-v5')", [hostname]);
    const job = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url, state, lease_token, lease_until, attempts, started_at)
       VALUES ($1, $2, 'running', gen_random_uuid(), clock_timestamp() - interval '1 second', $3, clock_timestamp())
       RETURNING id`, [hostname, `https://${hostname}/`, attempts]);
    return job.rows[0]!.id;
  }

  const attemptsOf = async (jobId: string) =>
    (await admin.query<{ attempts: number }>("SELECT attempts FROM public.ds_public_audit_jobs WHERE id = $1", [jobId]))
      .rows[0]!.attempts;

  it("recovers an expired lease back to the queue and retries it to completion", async () => {
    const hostname = host("lease");
    const jobId = await insertExpiredLease(hostname, 1);
    const job = await settled(hostname, jobId);
    expect(job.state).toBe("complete");
    expect(await attemptsOf(jobId)).toBe(2);
  });

  it("fails an expired lease with lease_expired once attempts are exhausted", async () => {
    const hostname = host("lease");
    const jobId = await insertExpiredLease(hostname, 3);
    const job = await settled(hostname, jobId);
    expect(job).toMatchObject({ state: "failed", public_error_code: "lease_expired", report_id: null });
  });

  it("keeps the role boundaries: ds_worker cannot admit, ds_api cannot claim, fail or publish", async () => {
    await expect(worker.query("SELECT * FROM public.ds_enqueue_public_audit('x.example.net', 'https://x.example.net/')"))
      .rejects.toThrow(/permission denied/u);
    await expect(api.query("SELECT * FROM public.ds_claim_next_public_audit(60000)")).rejects.toThrow(/permission denied/u);
    await expect(api.query("SELECT public.ds_fail_public_audit(gen_random_uuid(), gen_random_uuid(), 'capture_failed')"))
      .rejects.toThrow(/permission denied/u);
    await expect(new PostgresPublicAuditJobStore(api).recoverExpired(1)).rejects.toThrow(/permission denied/u);
  });
});
