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

function runtimeUrl(username?: string, password?: string): string {
  if (!ADMIN_DATABASE_URL) throw new Error("DS_TEST_DATABASE_URL_required");
  const url = new URL(ADMIN_DATABASE_URL);
  url.pathname = "/development_security_test_runtime";
  if (username !== undefined) url.username = username;
  if (password !== undefined) url.password = password;
  return url.toString();
}

describePostgres.sequential("public audit V2 worker persistence PostgreSQL", () => {
  let adminPool: Pool | undefined;
  let workerPool: Pool | undefined;
  let apiPool: Pool | undefined;
  const hostname = `v2-${randomUUID().replaceAll("-", "")}.example.org`;
  const reportId = randomUUID();
  const runId = randomUUID();
  const requestId = randomUUID();
  const analysisId = randomUUID();

  beforeAll(async () => {
    adminPool = new Pool({ connectionString: runtimeUrl(), max: 1 });
    workerPool = new Pool({ connectionString: runtimeUrl("ds_worker", WORKER_PASSWORD), max: 1 });
    apiPool = new Pool({ connectionString: runtimeUrl("ds_api", API_PASSWORD), max: 1 });
  });

  afterAll(async () => {
    await Promise.all([adminPool?.end(), workerPool?.end(), apiPool?.end()]);
  });

  it("claims a synthetic job and publishes the ReportV2 aggregate atomically for the API reader", async () => {
    const admin = adminPool!;
    const worker = workerPool!;
    const api = apiPool!;
    await admin.query(
      `INSERT INTO public.ds_domains(hostname, enrollment, profile_version)
       VALUES ($1, 'on_demand', 'public-audit-v1')`,
      [hostname],
    );
    const queued = await admin.query<{ id: string }>(
      `INSERT INTO public.ds_public_audit_jobs(hostname, target_url)
       VALUES ($1, $2) RETURNING id`,
      [hostname, `https://${hostname}/privacy`],
    );
    const jobId = queued.rows[0]!.id;
    const jobStore = new PostgresPublicAuditJobStore(worker);
    const claimed = await jobStore.claimNext(60_000);
    expect(claimed).toMatchObject({ jobId, hostname, targetUrl: `https://${hostname}/privacy` });
    expect(claimed).not.toBeNull();

    await expect(jobStore.renewLease(jobId, claimed!.leaseToken, 60_000)).resolves.toBe(true);
    await expect(jobStore.updateProgress(jobId, claimed!.leaseToken, {
      stage: "capture", code: "completed",
    })).resolves.toBe(true);

    const aggregate = publicAuditV2PersistenceFixture({
      reportId, runId, requestId, analysisId, hostname,
    });
    const requestedUrl404Context = {
      requestId,
      targetUrl: `https://${hostname}/privacy`,
      openedTargetUrls: {
        reject: `https://${hostname}/privacy`,
        accept_withdraw: `https://${hostname}/privacy`,
      },
    };
    const reportStore = new PostgresPublicAuditV2ReportStore(worker);
    await expect(reportStore.publishV2UnderLease(
      jobId,
      randomUUID(),
      aggregate,
      requestedUrl404Context,
      [],
    )).rejects.toThrow("public_audit_lease_lost");
    const uncommittedReport = await admin.query(
      "SELECT count(*)::integer AS count FROM public.ds_public_audit_reports WHERE id = $1",
      [reportId],
    );
    expect(uncommittedReport.rows[0]?.count).toBe(0);

    await expect(reportStore.publishV2UnderLease(
      jobId,
      claimed!.leaseToken,
      aggregate,
      requestedUrl404Context,
      [],
    )).resolves.toBe(reportId);

    const terminalJob = await admin.query<{ state: string; run_id: string; report_id: string }>(
      "SELECT state, run_id, report_id FROM public.ds_public_audit_jobs WHERE id = $1",
      [jobId],
    );
    expect(terminalJob.rows[0]).toEqual({ state: "complete", run_id: runId, report_id: reportId });

    const apiReport = await api.query<{
      report_id: string;
      hostname: string;
      report_json: Record<string, unknown>;
      run_json: Record<string, unknown>;
      capture_facts_json: Record<string, unknown>;
    }>("SELECT * FROM public.ds_read_public_audit_report($1::uuid)", [reportId]);
    expect(apiReport.rows[0]).toMatchObject({ report_id: reportId, hostname });
    expect(apiReport.rows[0]?.report_json).toEqual(aggregate.report);
    expect(apiReport.rows[0]?.run_json).toEqual(aggregate.run);
    expect(apiReport.rows[0]?.capture_facts_json).toEqual(aggregate.captureFacts);

    // The worker closes a failed publication under the same lease. If the publication had in fact been committed and only
    // its answer was lost, that close must change nothing.
    await expect(jobStore.renewLease(jobId, claimed!.leaseToken, 60_000)).resolves.toBe(false);
    await expect(jobStore.fail(jobId, claimed!.leaseToken, "persistence_failed")).resolves.toBe(false);
    const afterClose = await admin.query<{ state: string; report_id: string; public_error_code: string | null }>(
      "SELECT state, report_id, public_error_code FROM public.ds_public_audit_jobs WHERE id = $1",
      [jobId],
    );
    expect(afterClose.rows[0]).toEqual({ state: "complete", report_id: reportId, public_error_code: null });
  });
});
