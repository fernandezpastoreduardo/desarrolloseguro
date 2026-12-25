import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PublicAuditV2AdmissionService } from "./public-audit-v2-admission.service.js";
import {
  PostgresPublicAuditV2JobReader,
  PostgresPublicAuditV2RequestQueue,
} from "./public-audit-v2-postgres-admission.js";

/**
 * Runs against the provisioned runtime database created by `pnpm test:postgres`; skipped everywhere
 * else. The API uses its real `ds_api` role and queue transitions that belong to the Worker use the
 * real `ds_worker` role.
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
  return new Pool({ connectionString: url.toString(), max: 2 });
}

const host = () => `v2-${randomBytes(4).toString("hex")}.example.net`;

describePostgres.sequential("public audit V2 admission over PostgreSQL", () => {
  let api: Pool;
  let worker: Pool; // the real ds_worker role
  let service: PublicAuditV2AdmissionService;

  beforeAll(() => {
    api = runtimePool("ds_api", "desarrollo-seguro-api-test-only");
    worker = runtimePool("ds_worker", "desarrollo-seguro-worker-test-only");
    service = new PublicAuditV2AdmissionService(
      new PostgresPublicAuditV2RequestQueue(api),
      new PostgresPublicAuditV2JobReader(api),
    );
  });
  afterAll(async () => {
    await Promise.all([api?.end(), worker?.end()]);
  });

  const request = (hostname: string) =>
    service.requestAnalysis(hostname, { authorized: true, targetUrl: `https://${hostname}/` });

  it("walks queued -> running -> failed -> re-admitted, validating every snapshot", async () => {
    const hostname = host();
    const first = await request(hostname);
    expect(first).toMatchObject({ hostname, state: "queued" });
    expect((await request(hostname)).jobId).toBe(first.jobId);
    await expect(service.getJob(hostname, first.jobId)).resolves.toMatchObject({
      state: "queued", progress: null, startedAt: null, finishedAt: null, reportId: null, errorCode: null, failureCategory: null,
    });

    const claimed = await worker.query<{ job_id: string; lease_token: string }>(
      "SELECT job_id, lease_token FROM public.ds_claim_next_public_audit(60000)",
    );
    expect(claimed.rows[0]?.job_id).toBe(first.jobId);
    await expect(service.getJob(hostname, first.jobId)).resolves.toMatchObject({
      state: "running", progress: { stage: "target_resolution", code: "started" },
    });

    const token = claimed.rows[0]!.lease_token;
    await worker.query("SELECT public.ds_update_public_audit_progress($1, $2, $3::jsonb)",
      [first.jobId, token, JSON.stringify({ stage: "capture", code: "partial" })]);
    await expect(service.getJob(hostname, first.jobId)).resolves.toMatchObject({
      state: "running", progress: { stage: "capture", code: "partial" },
    });

    await worker.query("SELECT public.ds_fail_public_audit($1, $2, 'capture_failed')", [first.jobId, token]);
    await expect(service.getJob(hostname, first.jobId)).resolves.toMatchObject({
      state: "failed", progress: null, errorCode: "capture_failed", failureCategory: "undetermined_cause", reportId: null,
    });
    expect((await service.getJob(hostname, first.jobId)).finishedAt).not.toBeNull();

    const second = await request(hostname);
    expect(second.jobId).not.toBe(first.jobId);
    const retried = await worker.query<{ job_id: string; lease_token: string }>(
      "SELECT job_id, lease_token FROM public.ds_claim_next_public_audit(60000)",
    );
    await worker.query("SELECT public.ds_fail_public_audit($1, $2, 'lease_expired')", [retried.rows[0]!.job_id, retried.rows[0]!.lease_token]);
  });

  it("does not return a job under another hostname", async () => {
    const hostname = host();
    const { jobId } = await request(hostname);
    await expect(service.getJob(host(), jobId)).rejects.toMatchObject({ message: "public_audit_v2_job_not_found" });
    const claimed = await worker.query<{ job_id: string; lease_token: string }>("SELECT job_id, lease_token FROM public.ds_claim_next_public_audit(60000)");
    await worker.query("SELECT public.ds_fail_public_audit($1, $2, 'capture_failed')", [claimed.rows[0]!.job_id, claimed.rows[0]!.lease_token]);
  });

  it("maps SQL admission rejections to public codes", async () => {
    await expect(service.requestAnalysis("203.0.113.9", { authorized: true, targetUrl: "https://203.0.113.9/" }))
      .rejects.toMatchObject({ message: "invalid_hostname" });
    await expect(new PostgresPublicAuditV2RequestQueue(api).enqueue("a.example.net", "https://b.example.net/"))
      .rejects.toThrow("invalid_public_audit_admission");
    // Coherencia SQL con la regla de «%»: el servicio lo rechaza antes de la base, y ds_enqueue_public_audit
    // tampoco admite un «%» aunque llegue sin pasar por la API (su charset excluye «%»).
    await expect(service.requestAnalysis("ex%41mple.example.net", { authorized: true, targetUrl: "https://example.example.net/" }))
      .rejects.toMatchObject({ message: "hostname_percent_encoding" });
    await expect(new PostgresPublicAuditV2RequestQueue(api).enqueue("ex%41mple.example.net", "https://ex%41mple.example.net/"))
      .rejects.toMatchObject({ code: "scan_hostname_not_canonical" });
    await expect(api.query("SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", ["ex%41mple.example.net", "https://ex%41mple.example.net/"]))
      .rejects.toThrow("invalid_public_audit_admission");
    // H6: ds_enqueue_public_audit rechaza sufijos reservados con su código propio, aunque llegue sin la API.
    await expect(service.requestAnalysis("printer.local", { authorized: true, targetUrl: "https://printer.local/" }))
      .rejects.toMatchObject({ message: "hostname_reserved_suffix" });
    await expect(api.query("SELECT outcome, job_id FROM public.ds_enqueue_public_audit($1, $2)", ["x.test", "https://x.test/"]))
      .rejects.toThrow("hostname_reserved_suffix");
  });

  it("grants the API admission and status but no queue mutation", async () => {
    await expect(api.query("SELECT * FROM public.ds_claim_next_public_audit(60000)")).rejects.toThrow(/permission denied/u);
    await expect(api.query("SELECT public.ds_fail_public_audit(gen_random_uuid(), gen_random_uuid(), 'capture_failed')"))
      .rejects.toThrow(/permission denied/u);
    await expect(api.query("SELECT * FROM public.ds_public_audit_jobs")).rejects.toThrow(/permission denied/u);
    await expect(worker
      .query("SELECT * FROM public.ds_enqueue_public_audit('x.example.net', 'https://x.example.net/')"))
      .rejects.toThrow(/permission denied/u);
  });

  it("leaves the legacy V1 read path working for a hostname registered by V2 admission", async () => {
    const hostname = host();
    const { jobId } = await request(hostname);
    const legacy = new PostgresScanStore(api);
    const snapshot = await legacy.readPublicDomainSnapshot(hostname);
    expect(snapshot).toMatchObject({ hostname, enrollment: "on_demand", profileVersion: "domain-v5", lastReport: null });
    await expect(legacy.readPublicReportHistory(hostname, 12)).resolves.toEqual([]);
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/u);
    const claimed = await worker.query<{ job_id: string; lease_token: string }>("SELECT job_id, lease_token FROM public.ds_claim_next_public_audit(60000)");
    await worker.query("SELECT public.ds_fail_public_audit($1, $2, 'capture_failed')", [claimed.rows[0]!.job_id, claimed.rows[0]!.lease_token]);
  });

  it("reports capacity once ten jobs are waiting (runs last, leaves the queue full)", async () => {
    for (let index = 0; index < 10; index += 1) await request(host());
    await expect(request(host())).rejects.toMatchObject({ message: "public_audit_v2_capacity_reached" });
  });

  // Cada alta `on_demand` consume para siempre uno de los 1000 huecos: una solicitud rechazada no puede gastarlo.
  it("does not enrol a new domain when the V2 queue is full", async () => {
    const hostname = host();
    await expect(request(hostname)).rejects.toMatchObject({ message: "public_audit_v2_capacity_reached" });
    expect(await enrolments(hostname)).toBe(0);
  });

  it("does not enrol a new domain when the V1 queue is full", async () => {
    let outcome = "queued";
    for (let index = 0; index <= 10 && outcome === "queued"; index += 1) outcome = await requestV1(host());
    expect(outcome).toBe("capacity_reached");
    const hostname = host();
    expect(await requestV1(hostname)).toBe("capacity_reached");
    expect(await enrolments(hostname)).toBe(0);
  });

  async function requestV1(hostname: string): Promise<string> {
    const result = await api.query<{ outcome: string }>(
      "SELECT outcome FROM public.ds_request_on_demand_target_scan($1, $2)",
      [hostname, `https://${hostname}/`],
    );
    return result.rows[0]!.outcome;
  }

  async function enrolments(hostname: string): Promise<number> {
    const admin = runtimePool();
    try {
      const result = await admin.query<{ total: number }>(
        "SELECT count(*)::integer AS total FROM public.ds_domains WHERE hostname = $1", [hostname]);
      return result.rows[0]!.total;
    } finally {
      await admin.end();
    }
  }
});
