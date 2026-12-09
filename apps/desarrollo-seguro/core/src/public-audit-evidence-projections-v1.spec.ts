import { describe, expect, it } from "vitest";
import {
  canReadPublicAuditEvidenceV1,
  parsePublicAuditEvidenceProjectionsV1,
} from "./public-audit-evidence-projections-v1.js";

const ORIGINAL_REF = "d38bca2f-5379-4c8f-843d-8f39d755a2ce";
const SANITIZED_REF = "911e6c6d-b63f-45db-aac0-3c16d5799238";
const PUBLIC_REF = "a8099b57-57ab-4c3b-8c37-cc741c041a85";

describe("public audit evidence projections v1", () => {
  it("parses distinct original, sanitized, and public references", () => {
    expect(parsePublicAuditEvidenceProjectionsV1([
      {
        policyVersion: "public-audit-evidence-projections-v1",
        evidenceRef: ORIGINAL_REF,
        projection: "original",
        capturedAt: "2026-12-09T10:00:00.000Z",
        expiresAt: "2027-01-08T10:00:00.000Z",
      },
      {
        policyVersion: "public-audit-evidence-projections-v1",
        evidenceRef: SANITIZED_REF,
        projection: "sanitized",
      },
      {
        policyVersion: "public-audit-evidence-projections-v1",
        evidenceRef: PUBLIC_REF,
        projection: "public_report",
      },
    ])).toMatchObject([
      { evidenceRef: ORIGINAL_REF, projection: "original" },
      { evidenceRef: SANITIZED_REF, projection: "sanitized" },
      { evidenceRef: PUBLIC_REF, projection: "public_report" },
    ]);
  });

  it("enforces the fixed reader matrix", () => {
    expect(canReadPublicAuditEvidenceV1("original", "authorized_staff")).toBe(true);
    expect(canReadPublicAuditEvidenceV1("original", "luna")).toBe(false);
    expect(canReadPublicAuditEvidenceV1("original", "public")).toBe(false);
    expect(canReadPublicAuditEvidenceV1("sanitized", "authorized_staff")).toBe(true);
    expect(canReadPublicAuditEvidenceV1("sanitized", "luna")).toBe(true);
    expect(canReadPublicAuditEvidenceV1("sanitized", "public")).toBe(false);
    expect(canReadPublicAuditEvidenceV1("public_report", "authorized_staff")).toBe(true);
    expect(canReadPublicAuditEvidenceV1("public_report", "luna")).toBe(false);
    expect(canReadPublicAuditEvidenceV1("public_report", "public")).toBe(true);
  });

  it("rejects original evidence with any retention other than exactly thirty days", () => {
    const original = {
      policyVersion: "public-audit-evidence-projections-v1",
      evidenceRef: ORIGINAL_REF,
      projection: "original",
      capturedAt: "2026-12-09T10:00:00.000Z",
      expiresAt: "2027-01-08T10:00:00.001Z",
    };
    expect(() => parsePublicAuditEvidenceProjectionsV1([original]))
      .toThrow("public_audit_evidence_projections_invalid");
    expect(() => parsePublicAuditEvidenceProjectionsV1([{
      ...original,
      expiresAt: "2027-01-07T10:00:00.000Z",
    }])).toThrow("public_audit_evidence_projections_invalid");
  });

  it("rejects duplicate refs, expiry on a derived projection, and sensitive fields", () => {
    const sanitized = {
      policyVersion: "public-audit-evidence-projections-v1",
      evidenceRef: SANITIZED_REF,
      projection: "sanitized",
    };
    expect(() => parsePublicAuditEvidenceProjectionsV1([sanitized, sanitized]))
      .toThrow("public_audit_evidence_projections_invalid");
    expect(() => parsePublicAuditEvidenceProjectionsV1([{
      ...sanitized,
      expiresAt: "2027-01-08T10:00:00.000Z",
    }])).toThrow("public_audit_evidence_projections_invalid");
    expect(() => parsePublicAuditEvidenceProjectionsV1([{
      ...sanitized,
      storagePath: "/private/traffic/secret",
    }])).toThrow("public_audit_evidence_projections_invalid");
  });

  it("rejects invalid versions, UUIDs, projections, and non-canonical dates", () => {
    const original = {
      policyVersion: "public-audit-evidence-projections-v1",
      evidenceRef: ORIGINAL_REF,
      projection: "original",
      capturedAt: "2026-12-09T10:00:00Z",
      expiresAt: "2027-01-08T10:00:00.000Z",
    };
    expect(() => parsePublicAuditEvidenceProjectionsV1([{ ...original, policyVersion: "v2" }]))
      .toThrow("public_audit_evidence_projections_invalid");
    expect(() => parsePublicAuditEvidenceProjectionsV1([{ ...original, evidenceRef: "not-a-uuid" }]))
      .toThrow("public_audit_evidence_projections_invalid");
    expect(() => parsePublicAuditEvidenceProjectionsV1([{ ...original, projection: "raw" }]))
      .toThrow("public_audit_evidence_projections_invalid");
  });
});
