import { describe, expect, it, vi } from "vitest";
import type { TlsCertificateForensicsInputV1 } from "@desarrolloseguro/core";
import { createTransportV1EgressBroker } from "./transport-v1-egress-broker.js";
import type { TransportV1ObservationSource, TransportV1ProbeResult } from "./transport-v1-executor.js";

const HOSTNAME = "sample.example.net";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174111";
const JOB_ID = "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1";
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

const WIRE_RECORD: TlsCertificateForensicsInputV1 = {
  host: HOSTNAME,
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired",
  hostCertificateRelation: "not_covered",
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
  trustStore: "node_default_root_store",
};

function sourceReturning(operation: "tls" | "dns", probe: Partial<TransportV1ProbeResult>): TransportV1ObservationSource {
  const result = { evidence: {}, requestsCount: 1, bytesCount: 10, ...probe };
  return {
    sourceKind: "network",
    observeDns: operation === "dns" ? vi.fn().mockResolvedValue(result) : vi.fn(),
    observeTls: operation === "tls" ? vi.fn().mockResolvedValue(result) : vi.fn(),
    observeHttp: vi.fn(),
    observeHeaders: vi.fn(),
  } as unknown as TransportV1ObservationSource;
}

function request(operation: "tls" | "dns") {
  return { protocolVersion: 1, requestId: REQUEST_ID, hostname: HOSTNAME, operation };
}

describe("egress broker keeps the TLS-E record only on the tls probe, without touching the evidence", () => {
  it("passes a well-formed record on the tls probe response", async () => {
    const broker = createTransportV1EgressBroker(HOSTNAME, sourceReturning("tls", { certificateForensics: WIRE_RECORD }));
    const response = await broker(request("tls"), new AbortController().signal);

    expect(response.result.errorCode).toBeUndefined();
    expect(response.result.certificateForensics).toEqual(WIRE_RECORD);
    expect(response.result.evidence).toEqual({});
  });

  it("drops a record that is not from the tls probe, and keeps the probe", async () => {
    const broker = createTransportV1EgressBroker(HOSTNAME, sourceReturning("dns", { certificateForensics: WIRE_RECORD }));
    const response = await broker(request("dns"), new AbortController().signal);

    expect(response.result.errorCode).toBeUndefined();
    expect(response.result).not.toHaveProperty("certificateForensics");
  });

  it("drops a record with a job identifier injected by the sandbox without failing the probe", async () => {
    const broker = createTransportV1EgressBroker(
      HOSTNAME,
      sourceReturning("tls", { certificateForensics: { ...WIRE_RECORD, jobId: JOB_ID } as never }),
    );
    const response = await broker(request("tls"), new AbortController().signal);

    expect(response.result.errorCode).toBeUndefined();
    expect(response.result).not.toHaveProperty("certificateForensics");
    expect(response.result.certificateForensicsRejection).toBe("unexpected_field");
    expect(response.result.requestsCount).toBe(1);
    expect(JSON.stringify(response)).not.toContain(JOB_ID);
  });

  it("reports an oversized host or a wrong type as a counted rejection code, without failing the probe", async () => {
    const oversized = createTransportV1EgressBroker(
      HOSTNAME,
      sourceReturning("tls", { certificateForensics: { ...WIRE_RECORD, host: "h".repeat(257) } as never }),
    );
    const wrongType = createTransportV1EgressBroker(
      HOSTNAME,
      sourceReturning("tls", { certificateForensics: { ...WIRE_RECORD, observedAt: 1 } as never }),
    );

    for (const broker of [oversized, wrongType]) {
      const response = await broker(request("tls"), new AbortController().signal);
      expect(response.result.errorCode).toBeUndefined();
      expect(response.result).not.toHaveProperty("certificateForensics");
      expect(response.result.certificateForensicsRejection).toBe("invalid_value");
      expect(JSON.stringify(response)).not.toContain("h".repeat(257));
    }
  });
});
