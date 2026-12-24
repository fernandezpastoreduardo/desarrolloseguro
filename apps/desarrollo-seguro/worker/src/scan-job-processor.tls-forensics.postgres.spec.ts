import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PostgresScanStore, PostgresTlsCertificateForensicsStore } from "@desarrolloseguro/persistence";
import { ScanJobProcessor, type ScanExecutor } from "./scan-job-processor.js";
import { TransportV1NetworkExecutor, type TransportV1ObservationSource } from "./transport-v1-executor.js";

// Recorrido integrado: reclamar trabajo real → ejecutor (simulado) → completar en BD → guardar el registro TLS-E
// con el jobId asignado por el procesador. Solo se ejecuta contra el clúster PostgreSQL aislado del laboratorio.
const TEST_DATABASE_URL = process.env.DS_TEST_DATABASE_URL;
const TEST_POSTGRES_ISOLATED = process.env.DS_TEST_POSTGRES_ISOLATED;
const PROFILE = "controls-v1";
const HOSTNAME = "tls-forensics.example.net";
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");
const SANDBOX_JOB_ID = "d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2";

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

const RESULT = {
  scannerVersion: "scanner-test-version",
  startedAt: new Date("2026-12-24T10:00:00.000Z"),
  completedAt: new Date("2026-12-24T10:00:30.000Z"),
  verdict: "inconclusive" as const,
  scope: ["/"],
  checks: [
    {
      controlId: "DS-DNS-01",
      status: "unknown" as const,
      required: true,
      severity: "high",
      observedAt: new Date("2026-12-24T10:00:30.000Z"),
      targetPath: "/",
      method: "DNS",
      summary: "Prueba de almacenamiento sin conexión externa.",
      limitation: "No es un resultado operativo.",
      evidence: {},
    },
  ],
  metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
};

const describeIsolatedPostgres = hasSafeTestTarget() ? describe : describe.skip;

describeIsolatedPostgres.sequential("ScanJobProcessor stores the TLS-E record over PostgreSQL", () => {
  let pool: Pool;
  let store: PostgresScanStore;
  let forensics: PostgresTlsCertificateForensicsStore;

  beforeAll(async () => {
    if (!TEST_DATABASE_URL) return;
    pool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
    store = new PostgresScanStore(pool);
    forensics = new PostgresTlsCertificateForensicsStore(pool);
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

  it("stores the record linked to the scan job the processor completed", async () => {
    const jobId = await enqueue(HOSTNAME);
    const processor = new ScanJobProcessor(
      store,
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensics: WIRE_RECORD }) } as unknown as ScanExecutor,
      undefined,
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");

    const rows = await pool.query<{ job_id: string; host: string; leaf_sha256: string; expires_at: Date; observed_at: Date }>(
      "SELECT job_id, host, leaf_sha256, expires_at, observed_at FROM ds_tls_certificate_forensics",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ job_id: jobId, host: HOSTNAME, leaf_sha256: FINGERPRINT });
    expect(rows.rows[0]!.expires_at.getTime() - rows.rows[0]!.observed_at.getTime()).toBe(90 * 24 * 60 * 60 * 1000);
  });

  it("keeps the completed scan and stores nothing when the executor sends a sandbox-chosen job identifier", async () => {
    const jobId = await enqueue(HOSTNAME);
    const processor = new ScanJobProcessor(
      store,
      {
        execute: vi.fn().mockResolvedValue({
          ...RESULT,
          tlsCertificateForensics: { ...WIRE_RECORD, jobId: SANDBOX_JOB_ID },
        }),
      } as unknown as ScanExecutor,
      undefined,
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");

    const state = await pool.query<{ state: string }>("SELECT state FROM ds_scan_jobs WHERE id = $1", [jobId]);
    expect(state.rows[0]?.state).toBe("completed");
    const rows = await pool.query("SELECT job_id FROM ds_tls_certificate_forensics");
    expect(rows.rows).toHaveLength(0);
  });

  it("stores nothing when the processor claims no scan job", async () => {
    const processor = new ScanJobProcessor(
      store,
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensics: WIRE_RECORD }) } as unknown as ScanExecutor,
      undefined,
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("idle");
    const rows = await pool.query("SELECT job_id FROM ds_tls_certificate_forensics");
    expect(rows.rows).toHaveLength(0);
  });

  it("completes a transport-v1 scan whose certificate failed and keeps both the reason and the record", async () => {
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
    const processor = new ScanJobProcessor(
      store, new TransportV1NetworkExecutor(source), undefined, undefined, undefined, undefined, forensics);

    await expect(processor.processNext()).resolves.toBe("completed");

    const reason = await pool.query<{ reason: string }>(
      "SELECT evidence_json->>'certificateFailureReason' AS reason FROM ds_check_results WHERE control_id = 'DS-TLS-01'");
    expect(reason.rows).toEqual([{ reason: "expired" }]);
    const published = await pool.query(
      "SELECT 1 FROM ds_public_check_results WHERE evidence_json ? 'certificateFailureReason'");
    expect(published.rows).toHaveLength(0);
    const rows = await pool.query<{ job_id: string }>("SELECT job_id FROM ds_tls_certificate_forensics");
    expect(rows.rows).toEqual([{ job_id: queued.jobId }]);
  });

  async function enqueue(hostname: string): Promise<string> {
    const queued = await store.ensureFreshScan({ hostname, profileVersion: PROFILE, trigger: "requested" });
    if (queued.kind !== "queued") throw new Error("expected_queued_scan_job");
    return queued.jobId;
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
