import { describe, expect, it } from "vitest";
import { parsePublicAuditFindingsV1 } from "./public-audit-findings-v1.js";

const context = {
  evidenceRefs: ["evidence:browser-01", "evidence:browser-02"],
  sourceRefs: ["source:law-01", "source:policy-01"],
};

describe("parsePublicAuditFindingsV1", () => {
  it("keeps an unaccredited candidate separate from a confirmed finding", () => {
    expect(parsePublicAuditFindingsV1([
      candidateFinding(),
      accreditedFinding(),
    ], context)).toMatchObject([
      { status: "candidate", severity: "moderate", certainty: "possible" },
      { status: "accredited", severity: "grave", certainty: "confirmed" },
    ]);
  });

  it("requires evidence and confirmed certainty before accreditation", () => {
    expect(() => parsePublicAuditFindingsV1([
      { ...accreditedFinding(), evidenceRefs: [] },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...accreditedFinding(), certainty: "probable" },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), certainty: "confirmed" },
    ], context)).toThrow("public_audit_findings_invalid");
  });

  it("requires legal source refs and at least grave severity for an accredited legal violation", () => {
    const legalFinding = {
      ...accreditedFinding(),
      findingCode: "legal_cookie_before_consent",
      classification: "legal",
      sourceRefs: ["source:law-01"],
      legalBasisRefs: ["source:law-01"],
    };

    expect(parsePublicAuditFindingsV1([legalFinding], context)[0]).toMatchObject({
      classification: "legal",
      severity: "grave",
      legalBasisRefs: ["source:law-01"],
    });
    expect(() => parsePublicAuditFindingsV1([
      { ...legalFinding, severity: "moderate" },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...legalFinding, legalBasisRefs: [] },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...legalFinding, legalBasisRefs: ["source:unknown"] },
    ], context)).toThrow("public_audit_findings_invalid");
  });

  it("rejects orphaned references, duplicates, extra fields, and malformed collections", () => {
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), evidenceRefs: ["evidence:unknown"] },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), sourceRefs: ["source:unknown"] },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), unexpected: "secret" },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      candidateFinding(), candidateFinding(),
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), evidenceRefs: ["evidence:browser-01", "evidence:browser-01"] },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), phase: "unknown_phase" },
    ], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1("not-an-array", context))
      .toThrow("public_audit_findings_invalid");

    const tooManyFindings = Array.from({ length: 2_001 }, (_, index) => ({
      ...candidateFinding(),
      findingId: `00000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`,
    }));
    expect(() => parsePublicAuditFindingsV1(tooManyFindings, context))
      .toThrow("public_audit_findings_invalid");

    const manyEvidenceRefs = Array.from({ length: 65 }, (_, index) => `evidence:${index}`);
    expect(() => parsePublicAuditFindingsV1([
      { ...candidateFinding(), evidenceRefs: manyEvidenceRefs },
    ], { ...context, evidenceRefs: manyEvidenceRefs })).toThrow("public_audit_findings_invalid");
  });

  it("reconstructs the allowlisted shape without arbitrary page text", () => {
    const finding = parsePublicAuditFindingsV1([
      candidateFinding(),
    ], context)[0];

    expect(finding).not.toHaveProperty("pageText");
    expect(JSON.stringify(finding)).not.toContain("synthetic-secret");
  });
});

describe("acceptedVersions of the obsolete TLS finding", () => {
  const tlsFinding = () => ({
    ...accreditedFinding(),
    findingCode: "tls_obsolete_protocols_accepted",
    classification: "technical",
    severity: "moderate",
    phase: "before_consent",
    acceptedVersions: ["TLS 1.0", "TLS 1.1"],
  });

  it("accepts the closed list of obsolete versions in fixed order", () => {
    expect(parsePublicAuditFindingsV1([tlsFinding()], context)).toMatchObject([{ acceptedVersions: ["TLS 1.0", "TLS 1.1"] }]);
    expect(parsePublicAuditFindingsV1([{ ...tlsFinding(), acceptedVersions: ["TLS 1.1"] }], context))
      .toMatchObject([{ acceptedVersions: ["TLS 1.1"] }]);
  });

  it.each([
    ["free text", ["TLSv1.1"]],
    ["an unknown version", ["TLS 1.2"]],
    ["an empty list", []],
    ["a duplicate", ["TLS 1.1", "TLS 1.1"]],
    ["an unordered list", ["TLS 1.1", "TLS 1.0"]],
    ["a non-array value", "TLS 1.0"],
  ])("rejects %s", (_name, acceptedVersions) => {
    expect(() => parsePublicAuditFindingsV1([{ ...tlsFinding(), acceptedVersions }], context))
      .toThrow("public_audit_findings_invalid");
  });

  it("requires the list on an accredited obsolete TLS finding and forbids it on other findings", () => {
    const withoutList = { ...tlsFinding(), acceptedVersions: undefined };
    expect(() => parsePublicAuditFindingsV1([withoutList], context)).toThrow("public_audit_findings_invalid");
    expect(() => parsePublicAuditFindingsV1([{ ...accreditedFinding(), acceptedVersions: ["TLS 1.0"] }], context))
      .toThrow("public_audit_findings_invalid");
  });
});

function candidateFinding() {
  return {
    findingId: "c4f6db14-e640-47be-8f02-dcb32e745d23",
    findingCode: "analytics_before_choice",
    classification: "privacy",
    phase: "before_consent",
    status: "candidate",
    severity: "moderate",
    certainty: "possible",
    evidenceRefs: ["evidence:browser-01"],
    sourceRefs: ["source:policy-01"],
    legalBasisRefs: [],
  };
}

function accreditedFinding() {
  return {
    ...candidateFinding(),
    findingId: "7d4be4d9-95d8-4fdb-8640-18e9f4d72a75",
    findingCode: "consent_rejection_persisted",
    classification: "privacy",
    status: "accredited",
    severity: "grave",
    certainty: "confirmed",
    evidenceRefs: ["evidence:browser-02"],
    sourceRefs: [],
  };
}
