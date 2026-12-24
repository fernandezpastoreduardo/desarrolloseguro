import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PostgresScanStore, PostgresTlsCertificateForensicsStore } from "@desarrolloseguro/persistence";
import { ScanJobProcessor } from "./scan-job-processor.js";
import { createPublicAuditV2NetworkStage } from "./public-audit-v2-network-stage.js";
import { createPublicAuditV2ProgressSequence } from "./public-audit-v2-progress-sequence.js";
import { createTlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";
import { TransportV1NetworkExecutor, type TransportV1ObservationSource } from "./transport-v1-executor.js";

// PostgreSQL aislado del laboratorio. ScanJobProcessor completa un análisis transport-v1 con certificado inválido sin
// guardar registro; el registro TLS-E lo guarda la etapa de red V2, ligado a su trabajo de ds_public_audit_jobs.
const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
const PROFILE = "controls-v1";
const HOSTNAME = "tls-forensics.example.net";
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

const WIRE_RECORD = {
  host: HOSTNAME,
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired" as const,
  hostCertificateRelation: "not_covered" as const,
  leaf: {
    sha256: FINGERPRINT,
    commonName: HOSTNAME,
    subjectAltNames: [`DNS:${HOSTNAME}`],
    issuerCommonName: "Test CA",
    issuerOrganization: null,
    validFrom: "2026-01-01T00:00:00.000Z",
    validTo: "2026-06-01T00:00:00.000Z",
  },
  chainSha256: [FINGERPRINT],
  trustStore: "node_default_root_store" as const,
};

const describeIsolatedPostgres = hasSafeTestTarget() ? describe : describe.skip;

describeIsolatedPostgres.sequential("ScanJobProcessor stores the TLS-E record over PostgreSQL", () => {
  let pool: Pool;
  let store: PostgresScanStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
    store = new PostgresScanStore(pool);
    if (!(await store.healthCheck())) throw new Error("isolated_postgres_unavailable");
  });

  beforeEach(async () => {
    await pool.query(
      `TRUNCATE ds_tls_certificate_forensics, ds_scan_metrics, ds_check_results, ds_scan_runs,
       ds_scan_jobs, ds_domains CASCADE`,
    );
    await store.ensureDomain(HOSTNAME, "on_demand", PROFILE);
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("completes a transport-v1 scan whose certificate failed and keeps the reason but no record", async () => {
    const hostname = "tls-transport.example.net";
    await store.ensureDomain(hostname, "on_demand", "transport-v1");
    const queued = await store.ensureFreshScan({ hostname, profileVersion: "transport-v1", trigger: "requested" });
    if (queued.kind !== "queued") throw new Error("expected_queued_scan_job");
    const failed = { requestsCount: 1, bytesCount: 0, errorCode: "tls_certificate_invalid" as const };
    const source: TransportV1ObservationSource = {
      sourceKind: "network",
      observeDns: async () => ({ evidence: { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 }, requestsCount: 0, bytesCount: 0 }),
      observeTls: async () => ({
        ...failed,
        evidence: { certificateFailureReason: "expired" },
        certificateForensics: { ...WIRE_RECORD, host: hostname },
      }),
      observeHttp: async () => ({ ...failed, evidence: {} }),
      observeHeaders: async () => ({ ...failed, evidence: {} }),
    };
    const processor = new ScanJobProcessor(store, new TransportV1NetworkExecutor(source));

    await expect(processor.processNext()).resolves.toBe("completed");

    const reason = await pool.query<{ reason: string }>(
      "SELECT evidence_json->>'certificateFailureReason' AS reason FROM ds_check_results WHERE control_id = 'DS-TLS-01'");
    expect(reason.rows).toEqual([{ reason: "expired" }]);
    const published = await pool.query(
      "SELECT 1 FROM ds_public_check_results WHERE evidence_json ? 'certificateFailureReason'");
    expect(published.rows).toHaveLength(0);
    const rows = await pool.query("SELECT 1 FROM ds_tls_certificate_forensics");
    expect(rows.rows).toHaveLength(0);
  });
});

describeIsolatedPostgres.sequential("V2 network stage stores the TLS-E record as the real ds_worker role", () => {
  let admin: Pool;
  let worker: Pool;

  beforeAll(() => {
    admin = new Pool({ connectionString: runtimeUrl(), max: 1 });
    worker = new Pool({ connectionString: runtimeUrl("ds_worker", "desarrollo-seguro-worker-test-only"), max: 1 });
  });

  afterAll(async () => {
    await Promise.all([admin?.end(), worker?.end()]);
  });

  it("links the record to the claimed public audit job, and stores nothing with the flag off", async () => {
    const hostname = `tls-v2-${randomUUID().slice(0, 8)}.example.net`;
    await admin.query(
      "INSERT INTO ds_domains (hostname, enrollment, profile_version) VALUES ($1, 'on_demand', 'public-audit-v1')",
      [hostname],
    );
    const job = await admin.query<{ id: string }>(
      "INSERT INTO ds_public_audit_jobs (hostname, target_url) VALUES ($1, $2) RETURNING id",
      [hostname, `https://${hostname}/`],
    );
    const jobId = job.rows[0]!.id;
    const store = new PostgresTlsCertificateForensicsStore(worker);
    const emit = vi.fn();
    const measure = async (environment: NodeJS.ProcessEnv) => {
      const stage = createPublicAuditV2NetworkStage({
        runner: {
          execute: async (_job, _signal, onNetworkPhase) => {
            for (const stageName of ["target_resolution", "navigation"] as const) {
              if (stageName === "navigation") onNetworkPhase?.({ stage: stageName, code: "started" });
              onNetworkPhase?.({ stage: stageName, code: "completed" });
            }
            return { checks: [], tlsCertificateForensics: { ...WIRE_RECORD, hostCertificateRelation: "not_covered" as const, host: hostname } };
          },
        },
        now: () => new Date(),
        createId: randomUUID,
        recordTlsCertificateForensics: createTlsCertificateForensicsRecorder(environment, store, emit),
      });
      await stage.measure(
        { jobId, analysisId: jobId, hostname, profileVersion: "public-audit-v1", targetUrl: `https://${hostname}/`, leaseToken: randomUUID() },
        new AbortController().signal,
        createPublicAuditV2ProgressSequence(() => undefined),
      );
      return (await admin.query("SELECT job_id, host FROM ds_tls_certificate_forensics WHERE job_id = $1", [jobId])).rows;
    };

    await expect(measure({})).resolves.toEqual([]);
    await expect(measure({ DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "true" })).resolves.toEqual([{ job_id: jobId, host: hostname }]);
    expect(emit).not.toHaveBeenCalled();
  });

  function runtimeUrl(username?: string, password?: string): string {
    const url = new URL(TEST_DATABASE_URL!);
    url.pathname = "/development_security_test_runtime";
    if (username !== undefined) url.username = username;
    if (password !== undefined) url.password = password;
    return url.toString();
  }
});

function hasSafeTestTarget(): boolean {
  if (TEST_POSTGRES_ISOLATED !== "1" || !TEST_DATABASE_URL) return false;
  try {
    const url = new URL(TEST_DATABASE_URL);
    const databaseName = decodeURIComponent(url.pathname.slice(1));
    return (
      (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
      ["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
      databaseName.startsWith("development_security_test_") &&
      url.search === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}
