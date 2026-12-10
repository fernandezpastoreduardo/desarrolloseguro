import { describe, expect, it } from "vitest";
import {
  parsePublicAuditEvidenceManifestV1,
  PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION,
  type PublicAuditEvidenceManifestV1,
} from "./public-audit-evidence-manifest-v1.js";

const validManifest = (): PublicAuditEvidenceManifestV1 => ({
  policyVersion: PUBLIC_AUDIT_EVIDENCE_MANIFEST_VERSION,
  runId: "123e4567-e89b-42d3-a456-426614174000",
  artifacts: [{
    evidenceRef: "123e4567-e89b-42d3-a456-426614174001",
    capturedAt: "2026-12-09T10:00:00.000Z",
    sha256: "a".repeat(64),
    byteLength: 2048,
    formatVersion: "http-response-v1",
    collectorVersion: "browser-collector-1",
    consentPhase: "before_consent",
    expiresAt: "2027-01-08T10:00:00.000Z",
  }],
});

describe("public audit evidence manifest v1", () => {
  it("parses an exact, bounded custody manifest with a 30-day UTC expiry", () => {
    expect(parsePublicAuditEvidenceManifestV1(validManifest())).toEqual(validManifest());
  });

  it("allows different artifacts with identical content hashes", () => {
    const manifest = validManifest();
    manifest.artifacts.push({ ...manifest.artifacts[0]!, evidenceRef: "123e4567-e89b-42d3-a456-426614174002" });
    expect(parsePublicAuditEvidenceManifestV1(manifest).artifacts).toHaveLength(2);
    expect(manifest.artifacts[0]?.sha256).toBe(manifest.artifacts[1]?.sha256);
  });

  it.each([
    { policyVersion: "public-audit-evidence-v2" },
    { runId: "not-a-uuid" },
    { artifacts: [{ ...validManifest().artifacts[0], evidenceRef: "synthetic-secret" }] },
    { artifacts: [{ ...validManifest().artifacts[0], sha256: "sha256:secret" }] },
    { artifacts: [{ ...validManifest().artifacts[0], byteLength: Number.MAX_SAFE_INTEGER + 1 }] },
    { artifacts: [{ ...validManifest().artifacts[0], consentPhase: "later" }] },
    { artifacts: [{ ...validManifest().artifacts[0], capturedAt: "2026-12-09T10:00:00+01:00" }] },
    { artifacts: [{ ...validManifest().artifacts[0], expiresAt: "2027-01-09T10:00:00.000Z" }] },
    { artifacts: [{ ...validManifest().artifacts[0], secret: "synthetic-secret" }] },
  ])("rejects malformed or sensitive custody metadata: %o", (override) => {
    expect(() => parsePublicAuditEvidenceManifestV1({ ...validManifest(), ...override }))
      .toThrow("public_audit_evidence_manifest_invalid");
  });

  it("rejects duplicate artifact references and excessive manifest size", () => {
    const duplicate = validManifest();
    duplicate.artifacts.push({ ...duplicate.artifacts[0]! });
    expect(() => parsePublicAuditEvidenceManifestV1(duplicate)).toThrow("public_audit_evidence_manifest_invalid");

    const tooMany = validManifest();
    tooMany.artifacts = Array.from({ length: 10_001 }, (_, index) => ({
      ...validManifest().artifacts[0]!,
      evidenceRef: `${index.toString(16).padStart(8, "0")}-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    }));
    expect(() => parsePublicAuditEvidenceManifestV1(tooMany)).toThrow("public_audit_evidence_manifest_invalid");
  });

  it("reconstructs only allowlisted metadata without carrying input extras", () => {
    const input = { ...validManifest(), leakedBody: "must-not-be-retained" };
    expect(() => parsePublicAuditEvidenceManifestV1(input)).toThrow("public_audit_evidence_manifest_invalid");
    const parsed = parsePublicAuditEvidenceManifestV1(validManifest());
    expect(JSON.stringify(parsed)).not.toContain("secret");
    expect(JSON.stringify(parsed)).not.toContain("must-not-be-retained");
  });
});
