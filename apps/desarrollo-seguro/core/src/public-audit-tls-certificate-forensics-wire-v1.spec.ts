import { describe, expect, it } from "vitest";
import {
  parseTlsCertificateForensicsWireV1,
  readTlsCertificateForensicsWireV1,
  type TlsCertificateForensicsInputV1,
} from "./public-audit-tls-certificate-forensics-v1.js";

const FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");
const JOB_ID = "d1d1d1d1-d1d1-41d1-81d1-d1d1d1d1d1d1";

const validWire = (): TlsCertificateForensicsInputV1 => ({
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
});

describe("TLS certificate forensics wire record (TLS-E, strict channel)", () => {
  it("accepts the minimal wire record and returns it without any derived or identifying field", () => {
    expect(parseTlsCertificateForensicsWireV1(validWire())).toEqual(validWire());
  });

  it("rejects a job identifier injected from the sandbox", () => {
    expect(() => parseTlsCertificateForensicsWireV1({ ...validWire(), jobId: JOB_ID })).toThrow(/unexpected field/u);
  });

  it("rejects an expiry supplied from outside the trusted side", () => {
    expect(() =>
      parseTlsCertificateForensicsWireV1({ ...validWire(), expiresAt: "2099-01-01T00:00:00.000Z" }),
    ).toThrow(/unexpected field/u);
  });

  it("rejects personal or raw certificate material as extra fields", () => {
    expect(() => parseTlsCertificateForensicsWireV1({ ...validWire(), pem: "-----BEGIN CERTIFICATE-----" })).toThrow(
      /unexpected field/u,
    );
    expect(() => parseTlsCertificateForensicsWireV1({ ...validWire(), remoteAddress: "203.0.113.7" })).toThrow(
      /unexpected field/u,
    );
    expect(() =>
      parseTlsCertificateForensicsWireV1({ ...validWire(), leaf: { ...validWire().leaf, serialNumber: "01" } }),
    ).toThrow(/unexpected field/u);
  });

  it("rejects values that are not plain objects", () => {
    for (const value of [null, undefined, "record", 42, [], new Date()]) {
      expect(() => parseTlsCertificateForensicsWireV1(value)).toThrow(TypeError);
    }
  });

  it.each([
    ["a numeric observation time", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, observedAt: 1_767_000_000 })],
    ["a lowercase error code", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, authorizationErrorCode: "cert_has_expired" })],
    ["a host of 257 characters", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, host: "h".repeat(257) })],
    ["a chain of eleven entries", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, chainSha256: Array(11).fill(FINGERPRINT) })],
    ["more than 100 subject alternative names", (wire: TlsCertificateForensicsInputV1) => ({
      ...wire,
      leaf: { ...wire.leaf, subjectAltNames: Array(101).fill("DNS:a.example.net") },
    })],
    ["a non-array chain", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, chainSha256: FINGERPRINT as never })],
    ["an unknown trust store", (wire: TlsCertificateForensicsInputV1) => ({ ...wire, trustStore: "pinned_ca" as never })],
    ["a missing derived category", (wire: TlsCertificateForensicsInputV1) => ({
      host: wire.host,
      observedAt: wire.observedAt,
      authorizationErrorCode: wire.authorizationErrorCode,
      hostCertificateRelation: wire.hostCertificateRelation,
      leaf: wire.leaf,
      chainSha256: wire.chainSha256,
      trustStore: wire.trustStore,
    } as never)],
    ["an empty issuer organisation", (wire: TlsCertificateForensicsInputV1) => ({
      ...wire,
      leaf: { ...wire.leaf, issuerOrganization: "" },
    })],
    ["a non-ISO validity date", (wire: TlsCertificateForensicsInputV1) => ({
      ...wire,
      leaf: { ...wire.leaf, validTo: "ayer" },
    })],
  ])("rejects %s", (_label, mutate) => {
    expect(() => parseTlsCertificateForensicsWireV1(mutate(validWire()))).toThrow(TypeError);
  });

  it("reads a well-formed record as accepted and a malformed one as rejected with a closed code, never with its data", () => {
    expect(readTlsCertificateForensicsWireV1(validWire())).toEqual({ status: "accepted", record: validWire() });
    expect(readTlsCertificateForensicsWireV1({ ...validWire(), jobId: JOB_ID })).toEqual({
      status: "rejected",
      rejection: "unexpected_field",
    });
    expect(readTlsCertificateForensicsWireV1("record")).toEqual({ status: "rejected", rejection: "not_plain_object" });
    expect(readTlsCertificateForensicsWireV1({ ...validWire(), observedAt: 1 })).toEqual({
      status: "rejected",
      rejection: "invalid_value",
    });
  });
});
