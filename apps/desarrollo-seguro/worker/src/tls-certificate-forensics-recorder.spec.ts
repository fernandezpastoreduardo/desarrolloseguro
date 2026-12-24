import { describe, expect, it, vi } from "vitest";
import { createTlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";

const ON = { DS_TRANSPORT_TLS_VERIFICATION_ENABLED: "true" };
const JOB_ID = "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1";
const HOST = "sample.example.net";
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");
const RECORD = {
  host: HOST,
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired" as const,
  hostCertificateRelation: "not_covered" as const,
  leaf: {
    sha256: FINGERPRINT, commonName: HOST, subjectAltNames: [`DNS:${HOST}`], issuerCommonName: "Test CA",
    issuerOrganization: null, validFrom: "2026-01-01T00:00:00.000Z", validTo: "2026-06-01T00:00:00.000Z",
  },
  chainSha256: [FINGERPRINT],
  trustStore: "node_default_root_store" as const,
};

function setup(save = vi.fn().mockResolvedValue(undefined)) {
  const emit = vi.fn();
  const record = createTlsCertificateForensicsRecorder(ON, { save }, emit)!;
  return { save, emit, record };
}

describe("TLS-E recorder on the trusted side", () => {
  it("does not exist while the verification flag is off", () => {
    expect(createTlsCertificateForensicsRecorder({}, { save: vi.fn() }, vi.fn())).toBeUndefined();
  });

  it("stores the record with the job identifier assigned here", async () => {
    const { save, record } = setup();
    await record({ jobId: JOB_ID, hostname: HOST, record: RECORD });
    expect(save).toHaveBeenCalledOnce();
    expect(save.mock.calls[0]?.[0]).toBe(JOB_ID);
    expect(save.mock.calls[0]?.[1]).toMatchObject({ host: HOST, expiresAt: "2027-03-24T10:00:00.000Z" });
  });

  it.each([
    ["carries a job identifier chosen by the executor", { ...RECORD, jobId: "d2d2d2d2-d2d2-42d2-82d2-d2d2d2d2d2d2" }],
    ["describes another host", { ...RECORD, host: "other.example.net" }],
  ])("stores nothing when the record %s", async (_label, wire) => {
    const { save, emit, record } = setup();
    await record({ jobId: JOB_ID, hostname: HOST, record: wire as typeof RECORD });
    expect(save).not.toHaveBeenCalled();
    expect(emit.mock.calls[0]?.[0]).toMatchObject({ type: "tls_certificate_forensics_store_failed", jobId: JOB_ID });
  });

  it("never fails the job and reports only a code when the store fails", async () => {
    const { emit, record } = setup(vi.fn().mockRejectedValue(new Error(`insert rejected for ${FINGERPRINT}`)));
    await expect(record({ jobId: JOB_ID, hostname: HOST, record: RECORD })).resolves.toBeUndefined();
    expect(JSON.stringify(emit.mock.calls)).not.toContain(FINGERPRINT);
    expect(JSON.stringify(emit.mock.calls)).not.toContain(HOST);
  });

  it("counts a record discarded on the channel by its closed code, and stays silent with nothing to report", async () => {
    const { save, emit, record } = setup();
    await record({ jobId: JOB_ID, hostname: HOST });
    expect(emit).not.toHaveBeenCalled();
    await record({ jobId: JOB_ID, hostname: HOST, rejection: "invalid_value" });
    expect(emit.mock.calls[0]?.[0]).toMatchObject({
      type: "tls_certificate_forensics_record_rejected", jobId: JOB_ID, rejection: "invalid_value",
    });
    expect(save).not.toHaveBeenCalled();
  });
});
