import { describe, expect, it, vi } from "vitest";
import { ScanJobProcessor } from "./scan-job-processor.js";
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

describe("ScanJobProcessor and the internal TLS record (TLS-E)", () => {
  it("never persists the record fields with the scan: the record belongs to public audit jobs", async () => {
    const store = makeStore();
    const processor = new ScanJobProcessor(store, {
      execute: vi.fn().mockResolvedValue({
        ...RESULT, tlsCertificateForensics: WIRE_RECORD, tlsCertificateForensicsRejection: "invalid_value",
      }),
    });

    await expect(processor.processNext()).resolves.toBe("completed");

    const persisted = store.completeScan.mock.calls[0]?.[0];
    expect(persisted).not.toHaveProperty("tlsCertificateForensics");
    expect(persisted).not.toHaveProperty("tlsCertificateForensicsRejection");
  });
});
