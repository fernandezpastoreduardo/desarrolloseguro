import { describe, expect, it, vi } from "vitest";
import { ScanJobProcessor, type ScanJobTelemetryEvent } from "./scan-job-processor.js";
import type { ClaimedScanJob, ScanJobStore, ScanRunInput } from "@desarrolloseguro/persistence";

const LEASE_TOKEN = "fixture-lease-token";
const JOB: ClaimedScanJob = {
  id: "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1",
  hostname: "sample.example.net",
  targetUrl: null,
  profileVersion: "controls-v1",
  trigger: "requested",
  attempts: 1,
  leaseToken: LEASE_TOKEN,
  leaseUntil: new Date("2026-11-02T10:01:00.000Z"),
};
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");
const WIRE_RECORD = {
  host: "sample.example.net",
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired" as const,
  hostCertificateRelation: "not_covered",
  leaf: {
    sha256: FINGERPRINT,
    commonName: "sample.example.net",
    subjectAltNames: ["DNS:sample.example.net"],
    issuerCommonName: "Test CA",
    issuerOrganization: null,
    validFrom: "2026-01-01T00:00:00.000Z",
    validTo: "2026-06-01T00:00:00.000Z",
  },
  chainSha256: [FINGERPRINT],
  trustStore: "node_default_root_store" as const,
};
const RESULT: Omit<ScanRunInput, "jobId" | "leaseToken" | "hostname" | "profileVersion"> = {
  scannerVersion: "scanner-test-version",
  startedAt: new Date("2026-11-02T10:00:00.000Z"),
  completedAt: new Date("2026-11-02T10:00:30.000Z"),
  verdict: "inconclusive",
  scope: ["/"],
  checks: [
    {
      controlId: "DS-DNS-01",
      status: "unknown",
      required: true,
      severity: "high",
      observedAt: new Date("2026-11-02T10:00:30.000Z"),
      targetPath: "/",
      method: "DNS",
      summary: "Prueba de almacenamiento sin conexión externa.",
      limitation: "No es un resultado operativo.",
      evidence: {},
    },
  ],
  metrics: { requestsCount: 0, bytesCount: 0, durationMs: 0, pagesCount: 0 },
};

function makeStore(completeScan = vi.fn().mockResolvedValue("run-id")) {
  return {
    claimNextScan: vi.fn().mockResolvedValue(JOB),
    recoverExpiredLeases: vi.fn().mockResolvedValue(0),
    renewScanLease: vi.fn().mockResolvedValue(true),
    failScan: vi.fn().mockResolvedValue("retrying"),
    completeScan,
  } as unknown as ScanJobStore & { completeScan: ReturnType<typeof vi.fn> };
}

describe("ScanJobProcessor stores the internal TLS forensic record (TLS-E) on the trusted side", () => {
  it("stores the record with the job identifier assigned here, only after the scan completes", async () => {
    const store = makeStore();
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const processor = new ScanJobProcessor(
      store,
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensics: WIRE_RECORD }) },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");

    expect(store.completeScan).toHaveBeenCalledOnce();
    expect(store.completeScan.mock.calls[0]?.[0]).not.toHaveProperty("tlsCertificateForensics");
    expect(forensics.save).toHaveBeenCalledOnce();
    const [jobId, record] = forensics.save.mock.calls[0] ?? [];
    expect(jobId).toBe(JOB.id);
    expect(record).toMatchObject({
      host: "sample.example.net",
      expiresAt: "2027-03-24T10:00:00.000Z",
      authorizationErrorCode: "CERT_HAS_EXPIRED",
    });
    expect(forensics.save.mock.invocationCallOrder[0]).toBeGreaterThan(
      store.completeScan.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("keeps the completed outcome and reports only a code when the forensic store fails", async () => {
    const telemetry = vi.fn<(event: ScanJobTelemetryEvent) => void>();
    const forensics = {
      save: vi.fn().mockRejectedValue(new Error(`insert rejected for ${FINGERPRINT}`)),
    };
    const processor = new ScanJobProcessor(
      makeStore(),
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensics: WIRE_RECORD }) },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      telemetry,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");

    const failure = telemetry.mock.calls.map(([event]) => event).find(
      (event) => event.type === "tls_certificate_forensics_store_failed",
    );
    expect(failure).toBeDefined();
    expect(JSON.stringify(telemetry.mock.calls)).not.toContain(FINGERPRINT);
    expect(JSON.stringify(telemetry.mock.calls)).not.toContain("sample.example.net");
  });

  it("does not store a record for a scan that did not complete", async () => {
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const processor = new ScanJobProcessor(
      makeStore(vi.fn().mockRejectedValue(new Error("database unavailable"))),
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensics: WIRE_RECORD }) },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await processor.processNext();

    expect(forensics.save).not.toHaveBeenCalled();
  });

  it("rejects a record carrying a job identifier from the executor and keeps the scan completed", async () => {
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const processor = new ScanJobProcessor(
      makeStore(),
      {
        execute: vi.fn().mockResolvedValue({
          ...RESULT,
          tlsCertificateForensics: { ...WIRE_RECORD, jobId: "d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2" },
        }),
      },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");
    expect(forensics.save).not.toHaveBeenCalled();
  });

  it("does not store a record whose host is not the host of the claimed job", async () => {
    const telemetry = vi.fn<(event: ScanJobTelemetryEvent) => void>();
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const processor = new ScanJobProcessor(
      makeStore(),
      {
        execute: vi.fn().mockResolvedValue({
          ...RESULT,
          tlsCertificateForensics: { ...WIRE_RECORD, host: "other-host.example.net" },
        }),
      },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      telemetry,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");
    expect(forensics.save).not.toHaveBeenCalled();
    expect(telemetry.mock.calls.map(([event]) => event.type)).toContain("tls_certificate_forensics_store_failed");
  });

  it("counts a rejected record as a safe telemetry event, without storing it or persisting the code in the result", async () => {
    const telemetry = vi.fn<(event: ScanJobTelemetryEvent) => void>();
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const store = makeStore();
    const processor = new ScanJobProcessor(
      store,
      { execute: vi.fn().mockResolvedValue({ ...RESULT, tlsCertificateForensicsRejection: "unexpected_field" }) },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      telemetry,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");
    expect(forensics.save).not.toHaveBeenCalled();
    const rejected = telemetry.mock.calls.map(([event]) => event).filter(
      (event) => event.type === "tls_certificate_forensics_record_rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ rejection: "unexpected_field", jobId: JOB.id });
    expect(JSON.stringify(telemetry.mock.calls)).not.toContain("sample.example.net");
    expect(JSON.stringify(store.completeScan.mock.calls)).not.toContain("tlsCertificateForensicsRejection");
  });

  it("persists nothing extra when the executor sends no record", async () => {
    const forensics = { save: vi.fn().mockResolvedValue(undefined) };
    const processor = new ScanJobProcessor(
      makeStore(),
      { execute: vi.fn().mockResolvedValue(RESULT) },
      () => new Date("2026-12-24T10:00:01.000Z"),
      undefined,
      undefined,
      undefined,
      forensics,
    );

    await expect(processor.processNext()).resolves.toBe("completed");
    expect(forensics.save).not.toHaveBeenCalled();
  });
});
