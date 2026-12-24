import { describe, expect, it } from "vitest";
import {
  TLS_CERTIFICATE_FORENSICS_RETENTION_DAYS,
  buildTlsCertificateForensicsV1,
  type TlsCertificateForensicsInputV1,
} from "./public-audit-tls-certificate-forensics-v1.js";

const FINGERPRINT = Array.from({ length: 32 }, (_, index) => (index * 7 % 256).toString(16).toUpperCase().padStart(2, "0")).join(":");
const OTHER_FINGERPRINT = Array.from({ length: 32 }, () => "AB").join(":");

const validInput = (): TlsCertificateForensicsInputV1 => ({
  host: "sitio.example",
  observedAt: "2026-12-24T10:00:00.000Z",
  authorizationErrorCode: "CERT_HAS_EXPIRED",
  derivedCategory: "expired",
  hostCertificateRelation: "not_covered",
  leaf: {
    sha256: FINGERPRINT,
    commonName: "sitio.example",
    subjectAltNames: ["DNS:sitio.example", "DNS:www.sitio.example"],
    issuerCommonName: "Autoridad de prueba",
    issuerOrganization: null,
    validFrom: "2020-01-01T00:00:00.000Z",
    validTo: "2021-01-01T00:00:00.000Z",
  },
  chainSha256: [FINGERPRINT, OTHER_FINGERPRINT],
  trustStore: "node_default_root_store",
});

describe("internal TLS certificate forensics (TLS-E)", () => {
  it("keeps the record for 90 days from the observation and nothing else", () => {
    expect(TLS_CERTIFICATE_FORENSICS_RETENTION_DAYS).toBe(90);
    const record = buildTlsCertificateForensicsV1(validInput());
    expect(record.expiresAt).toBe("2027-03-24T10:00:00.000Z");
    expect(Object.keys(record).sort()).toEqual([
      "authorizationErrorCode", "chainSha256", "derivedCategory", "expiresAt", "host", "hostCertificateRelation", "leaf", "observedAt", "trustStore",
    ]);
    expect(Object.keys(record.leaf).sort()).toEqual([
      "commonName", "issuerCommonName", "issuerOrganization", "sha256", "subjectAltNames", "validFrom", "validTo",
    ]);
  });

  it("accepts a null derived category when the verification code is not mapped, without guessing one", () => {
    const record = buildTlsCertificateForensicsV1({ ...validInput(), authorizationErrorCode: "SOMETHING_NEW", derivedCategory: null });
    expect(record.derivedCategory).toBeNull();
  });

  it("refuses to build a record with data outside the minimal set, so a PEM or an IP cannot slip in", () => {
    expect(() => buildTlsCertificateForensicsV1({ ...validInput(), pem: "-----BEGIN CERTIFICATE-----" } as never)).toThrow(/unexpected field/u);
    expect(() => buildTlsCertificateForensicsV1({ ...validInput(), remoteAddress: "203.0.113.7" } as never)).toThrow(/unexpected field/u);
  });

  it("keeps CN and SAN only when the certificate does not cover the examined host (dictamen 32)", () => {
    const covered = { ...validInput(), hostCertificateRelation: "covered" as const };
    const bare = { ...covered, leaf: { ...covered.leaf, commonName: null, subjectAltNames: [] } };
    expect(buildTlsCertificateForensicsV1(bare).leaf).toMatchObject({ commonName: null, subjectAltNames: [] });
    expect(() => buildTlsCertificateForensicsV1({ ...covered, leaf: { ...bare.leaf, commonName: "sitio.example" } })).toThrow(/covers the host/u);
    expect(() => buildTlsCertificateForensicsV1({ ...covered, leaf: { ...bare.leaf, subjectAltNames: ["DNS:tercero.example"] } })).toThrow(/covers the host/u);
    expect(buildTlsCertificateForensicsV1(validInput()).leaf.subjectAltNames).toEqual(validInput().leaf.subjectAltNames);
  });

  it.each(["IP Address:203.0.113.7", "email:persona@example.net", "URI:https://example.net/u"])(
    "rejects a subject alternative name that is not a DNS name: %s",
    (entry) => {
      expect(() => buildTlsCertificateForensicsV1({ ...validInput(), leaf: { ...validInput().leaf, subjectAltNames: [entry] } })).toThrow(/DNS/u);
    },
  );

  it.each([
    ["an unknown host relation", (input: TlsCertificateForensicsInputV1) => ({ ...input, hostCertificateRelation: "maybe" as never })],
    ["a missing host relation", (input: TlsCertificateForensicsInputV1) => ({ ...input, hostCertificateRelation: undefined as never })],
    ["a fingerprint with the wrong length", (input: TlsCertificateForensicsInputV1) => ({ ...input, leaf: { ...input.leaf, sha256: "AB:CD" } })],
    ["a lowercase fingerprint", (input: TlsCertificateForensicsInputV1) => ({ ...input, leaf: { ...input.leaf, sha256: FINGERPRINT.toLowerCase() } })],
    ["a chain entry that is not a fingerprint", (input: TlsCertificateForensicsInputV1) => ({ ...input, chainSha256: ["nope"] })],
    ["an invalid observation time", (input: TlsCertificateForensicsInputV1) => ({ ...input, observedAt: "ayer" })],
    ["an empty host", (input: TlsCertificateForensicsInputV1) => ({ ...input, host: "" })],
    ["an unknown derived category", (input: TlsCertificateForensicsInputV1) => ({ ...input, derivedCategory: "revoked" as never })],
    ["a chain longer than ten certificates", (input: TlsCertificateForensicsInputV1) => ({ ...input, chainSha256: Array(11).fill(FINGERPRINT) })],
  ])("fails loudly on %s instead of substituting a default", (_label, mutate) => {
    expect(() => buildTlsCertificateForensicsV1(mutate(validInput()))).toThrow(TypeError);
  });
});
