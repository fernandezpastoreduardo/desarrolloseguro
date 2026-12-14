import { describe, expect, it } from "vitest";
import { parsePublicAuditScoreV1, parsePublicAuditReportV1 } from "./public-audit-score-v1.js";

const FINDINGS = [
  { findingId: "d38bca2f-5379-4c8f-843d-8f39d755a2ce", severity: "grave", status: "accredited" },
] as const;

describe("public audit score v1", () => {
  it("accepts a score within the cap caused by accredited grave findings", () => {
    expect(parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "scored",
      value: 50,
      reasonCodes: [],
      severityCaps: [{ findingId: FINDINGS[0].findingId, severity: "grave", maximum: 50 }],
    }, "complete", FINDINGS)).toMatchObject({ state: "scored", value: 50 });
    expect(() => parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "scored",
      value: 51,
      reasonCodes: [],
      severityCaps: [{ findingId: FINDINGS[0].findingId, severity: "grave", maximum: 50 }],
    }, "complete", FINDINGS)).toThrow("public_audit_score_invalid");
  });

  it("requires no numeric score when essential observation is incomplete", () => {
    expect(parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["essential_observation_incomplete"],
      severityCaps: [],
    }, "incomplete", [])).toMatchObject({ state: "not_evaluable", value: null });
    expect(() => parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "scored",
      value: 80,
      reasonCodes: [],
      severityCaps: [],
    }, "incomplete", [])).toThrow("public_audit_score_invalid");
  });

  it("requires the critical cap and rejects unsupported reasons and fields", () => {
    const critical = [{ findingId: FINDINGS[0].findingId, severity: "critical", status: "accredited" }] as const;
    expect(parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "scored",
      value: 39,
      reasonCodes: [],
      severityCaps: [{ findingId: FINDINGS[0].findingId, severity: "critical", maximum: 39 }],
    }, "complete", critical)).toMatchObject({ value: 39 });
    expect(() => parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "scored",
      value: 40,
      reasonCodes: [],
      severityCaps: [{ findingId: FINDINGS[0].findingId, severity: "critical", maximum: 39 }],
    }, "complete", critical)).toThrow("public_audit_score_invalid");
    expect(() => parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["private_exception_message"],
      severityCaps: [],
    }, "complete", [])).toThrow("public_audit_score_invalid");
    expect(() => parsePublicAuditScoreV1({
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["required_evidence_missing"],
      severityCaps: [],
    }, "complete", critical)).toThrow("public_audit_score_invalid");
  });
});

describe("public audit report v1", () => {
  it("keeps the original and final hostname in one report and rejects raw fields", () => {
    const report = {
      policyVersion: "public-audit-report-v1",
      runId: "d38bca2f-5379-4c8f-843d-8f39d755a2ce",
      hostname: "example.com",
      finalHostname: "www.example.com",
      completedAt: "2026-12-09T10:00:00.000Z",
      status: "complete",
      redirectChain: [{ fromHostname: "example.com", toHostname: "www.example.com", statusCode: 301 }],
      consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
      coverage: { observedControlCount: 12, unobservedControlCount: 0, essentialObservationStatus: "complete" },
      score: { policyVersion: "public-audit-score-v1", rubricVersion: "public-audit-rubric-v1", state: "not_evaluable", value: null, reasonCodes: ["required_evidence_missing"], severityCaps: [] },
      findings: [],
      sourceRefs: ["source-1"],
      publicEvidenceRefs: ["911e6c6d-b63f-45db-aac0-3c16d5799238"],
      limitationCodes: [],
    };
    expect(parsePublicAuditReportV1(report)).toMatchObject({ hostname: "example.com", finalHostname: "www.example.com" });
    expect(() => parsePublicAuditReportV1({ ...report, evidenceBody: "sensitive" }))
      .toThrow("public_audit_report_invalid");
    expect(() => parsePublicAuditReportV1({ ...report, redirectChain: [{ ...report.redirectChain[0], toPath: "/private?token=x" }] }))
      .toThrow("public_audit_report_invalid");
    expect(() => parsePublicAuditReportV1({ ...report, limitationCodes: ["arbitrary_text_that_might_expose_data"] }))
      .toThrow("public_audit_report_invalid");
  });
});
