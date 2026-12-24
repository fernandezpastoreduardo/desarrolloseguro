import { describe, expect, it } from "vitest";
import { parseTransportV1ExecutorResponse } from "./transport-v1-executor-protocol.js";

const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174001";
const JOB_ID = "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1";
const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

const WIRE_RECORD = {
  host: "sample.example.net",
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired",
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
  trustStore: "node_default_root_store",
};

function check(controlId: string, method: string) {
  return {
    controlId,
    status: "unknown",
    required: true,
    severity: "high",
    observedAt: "2026-12-24T10:00:30.000Z",
    targetPath: "/",
    method,
    summary: "Fixture observation.",
    limitation: "Fixture only.",
    evidence: {},
  };
}

function transportResult(extra: Record<string, unknown>) {
  return {
    scannerVersion: "transport-v1-network-adapter-1",
    startedAt: "2026-12-24T10:00:00.000Z",
    completedAt: "2026-12-24T10:00:30.000Z",
    verdict: "inconclusive",
    scope: ["/"],
    checks: [
      check("DS-DNS-01", "DNS"),
      check("DS-TLS-01", "TLS"),
      check("DS-HTTP-01", "HEAD"),
      check("DS-HTTP-01", "GET"),
      check("DS-HDR-01", "GET"),
    ],
    metrics: { requestsCount: 1, bytesCount: 10, durationMs: 100, pagesCount: 0 },
    ...extra,
  };
}

function parse(result: Record<string, unknown>) {
  return parseTransportV1ExecutorResponse(
    { protocolVersion: 1, requestId: REQUEST_ID, result },
    REQUEST_ID,
    "transport-v1",
    "/",
  );
}

describe("transport-v1 TLS forensics on the executor channel (trusted side)", () => {
  it("passes a well-formed record through without any job identifier", () => {
    const response = parse(transportResult({ tlsCertificateForensics: WIRE_RECORD }));
    if ("errorCode" in response) throw new Error("unexpected failure response");
    expect(response.result.tlsCertificateForensics).toEqual(WIRE_RECORD);
    expect(response.result.checks).toHaveLength(5);
  });

  it("drops a record that carries a job identifier injected by the sandbox, keeping the analysis", () => {
    const response = parse(transportResult({ tlsCertificateForensics: { ...WIRE_RECORD, jobId: JOB_ID } }));
    if ("errorCode" in response) throw new Error("unexpected failure response");
    expect(response.result.tlsCertificateForensics).toBeUndefined();
    expect(response.result.checks).toHaveLength(5);
    expect(JSON.stringify(response)).not.toContain(JOB_ID);
  });

  it.each([
    ["an oversized host", { ...WIRE_RECORD, host: "h".repeat(257) }, "invalid_value"],
    ["a numeric observation time", { ...WIRE_RECORD, observedAt: 1_767_000_000 }, "invalid_value"],
    ["an extra raw certificate field", { ...WIRE_RECORD, pem: "-----BEGIN CERTIFICATE-----" }, "unexpected_field"],
    ["a chain that does not start with the leaf", { ...WIRE_RECORD, chainSha256: ["CD:CD"] }, "invalid_value"],
  ])("reports a record with %s as a rejection code without failing the response", (_label, record, rejection) => {
    const response = parse(transportResult({ tlsCertificateForensics: record }));
    if ("errorCode" in response) throw new Error("unexpected failure response");
    expect(response.result.tlsCertificateForensics).toBeUndefined();
    expect(response.result.tlsCertificateForensicsRejection).toBe(rejection);
    expect(response.result.checks).toHaveLength(5);
    expect(JSON.stringify(response)).not.toContain(FINGERPRINT);
  });

  it("reports a non-object record as not_plain_object and a valid one without any rejection code", () => {
    const rejected = parse(transportResult({ tlsCertificateForensics: "record" }));
    if ("errorCode" in rejected) throw new Error("unexpected failure response");
    expect(rejected.result.tlsCertificateForensicsRejection).toBe("not_plain_object");

    const accepted = parse(transportResult({ tlsCertificateForensics: WIRE_RECORD }));
    if ("errorCode" in accepted) throw new Error("unexpected failure response");
    expect(accepted.result).not.toHaveProperty("tlsCertificateForensicsRejection");
  });

  it("never lets the record reach the published metrics or verdict", () => {
    const response = parse(transportResult({ tlsCertificateForensics: WIRE_RECORD }));
    if ("errorCode" in response) throw new Error("unexpected failure response");
    expect(response.result.verdict).toBe("inconclusive");
    expect(JSON.stringify(response.result.checks)).not.toContain(FINGERPRINT);
  });
});
