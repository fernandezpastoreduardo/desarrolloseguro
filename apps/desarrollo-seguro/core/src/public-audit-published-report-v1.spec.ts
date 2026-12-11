import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV1 } from "./public-audit-rubric-v1.js";
import { parsePublicAuditPublishedReportV1 } from "./public-audit-published-report-v1.js";

const reportId = "123e4567-e89b-42d3-a456-426614174100";
const findingId = "123e4567-e89b-42d3-a456-426614174101";
const requestEvidenceId = "123e4567-e89b-42d3-a456-426614174102";
const attributionEvidenceId = "123e4567-e89b-42d3-a456-426614174103";
const lawRef = "eu-gdpr";
const measurementRef = "auditor-network";
const at = "2026-12-10T12:00:00.000Z";

type TestReport = Record<string, unknown> & {
  status: string;
  timeline: Array<Record<string, unknown>>;
  coverage: Record<string, unknown>;
  diagnostics: Record<string, unknown> & { diagnostics: Array<Record<string, unknown>>; limitations: Array<Record<string, unknown>> };
  score: Record<string, unknown>;
  factGroups: Array<Record<string, unknown>>;
  rubric: Record<string, unknown>;
  observations: Array<Record<string, unknown> & { evidenceRefs: string[] }>;
  recipientObservationStatus: string;
  dataFlows: Array<Record<string, unknown> & {
    evidenceRefs: string[];
    recipient: { organization: { name: string; evidenceRefs: string[]; sourceRefs: string[] } };
  }>;
  findings: Array<Record<string, unknown>>;
  sources: Array<Record<string, unknown>>;
  evidence: Array<Record<string, unknown>>;
  legalConsequences: Array<Record<string, unknown> & {
    findingId: string;
    provisions: Array<Record<string, unknown> & { sanction: Record<string, unknown> & { currency: string; conditionCodes: string[] } }>;
  }>;
  finalHostname: string;
};

describe("public audit published report v1", () => {
  it("parses a complete report with safe observations, findings, sources and legal consequence", () => {
    const report = parsePublicAuditPublishedReportV1(validReport());

    expect(report.policyVersion).toBe("public-audit-published-report-v1");
    expect(report.redirectChain).toEqual([]);
    expect(report.findings[0]).toMatchObject({ status: "accredited", certainty: "confirmed", severity: "grave" });
    expect(report.dataFlows[0]?.recipient.organization?.name).toBe("Example Analytics Ltd");
    expect(report.legalConsequences[0]?.provisions[0]).toMatchObject({
      article: "6.1.a",
      competentAuthority: { code: "aepd", sourceRefs: [lawRef] },
      sanction: { maximumAmount: 20_000_000, percentageOfTurnover: 4 },
    });
  });

  it("rejects failed job results as published reports", () => {
    const report = validReport();
    report.status = "failed";

    expect(() => parsePublicAuditPublishedReportV1(report)).toThrow("public_audit_published_report_invalid");
  });

  it("requires the legal summary when a legal infringement is accredited and confirmed", () => {
    const input = validReport();
    input.summaryCode = "accredited_findings";

    expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
  });

  it("recalculates the complete rubric and rejects a visible score that hides group penalties", () => {
    const input = validReport();
    input.score.value = 100;
    input.rubric.score = 100;

    expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
  });

  it("compares the recalculated rubric independently of object property insertion order", () => {
    const input = validReport();
    input.rubric = reverseObjectKeys(input.rubric) as Record<string, unknown>;

    expect(parsePublicAuditPublishedReportV1(input).rubric).toEqual(validReport().rubric);
  });

  it("requires the report, visible score, and calculated rubric to name the same version", () => {
    const input = validReport();
    input.rubricVersion = "public-audit-rubric-v2";

    expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
  });

  it("requires evidence for observed deterministic controls", () => {
    const input = validReport();
    input.observations[0]!.evidenceRefs = [];

    expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
  });

  it("requires accredited findings to determine the summary before run status", () => {
    for (const summaryCode of ["audit_complete", "audit_incomplete", "audit_failed"] as const) {
      const input = validReport();
      input.summaryCode = summaryCode;
      expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
    }

    const nonLegalAccredited = validReport();
    nonLegalAccredited.summaryCode = "audit_complete";
    nonLegalAccredited.findings[0]!.classification = "privacy";
    nonLegalAccredited.findings[0]!.sourceRefs = [];
    nonLegalAccredited.findings[0]!.legalBasisRefs = [];
    nonLegalAccredited.legalConsequences = [];
    expect(() => parsePublicAuditPublishedReportV1(nonLegalAccredited)).toThrow("public_audit_published_report_invalid");

    nonLegalAccredited.summaryCode = "accredited_findings";
    expect(parsePublicAuditPublishedReportV1(nonLegalAccredited).summaryCode).toBe("accredited_findings");
  });

  it("preserves a three-letter uppercase currency code and requires sanction conditions", () => {
    const input = validReport();
    input.legalConsequences[0]!.provisions[0]!.sanction.currency = "USD";
    expect(parsePublicAuditPublishedReportV1(input).legalConsequences[0]?.provisions[0]?.sanction.currency).toBe("USD");

    const withoutConditions = validReport();
    withoutConditions.legalConsequences[0]!.provisions[0]!.sanction.conditionCodes = [];
    expect(() => parsePublicAuditPublishedReportV1(withoutConditions)).toThrow("public_audit_published_report_invalid");

    const invalidCurrency = validReport();
    invalidCurrency.legalConsequences[0]!.provisions[0]!.sanction.currency = "usd";
    expect(() => parsePublicAuditPublishedReportV1(invalidCurrency)).toThrow("public_audit_published_report_invalid");
  });

  it("rejects format and bidi controls in recipient organization names", () => {
    for (const name of ["Example\u200e Analytics Ltd", "Example\u202e Analytics Ltd", "Example\u0085 Analytics Ltd"]) {
      const input = validReport();
      input.dataFlows[0]!.recipient.organization!.name = name;
      expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
    }
  });

  it("allows an incomplete run without a score and preserves unavailable receiver coverage", () => {
    const input = validReport();
    input.status = "incomplete";
    input.timeline[2] = { stage: "capture", state: "incomplete", causeCode: "browser_runtime_unavailable" };
    input.diagnostics.diagnostics = [{ stage: "capture", code: "browser_runtime_unavailable", effect: "stage_failed" }];
    input.coverage.essentialObservationStatus = "incomplete";
    input.score = {
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["essential_observation_incomplete"],
      severityCaps: [{ findingId, severity: "grave", maximum: 50 }],
    };
    input.rubric.score = null;
    input.rubric.reasonCode = "essential_observation_incomplete";
    input.recipientObservationStatus = "unknown";
    input.dataFlows = [];

    expect(parsePublicAuditPublishedReportV1(input)).toMatchObject({
      status: "incomplete",
      score: { value: null, state: "not_evaluable" },
      recipientObservationStatus: "unknown",
    });
  });

  it("rejects numeric scores when essential observation coverage is incomplete", () => {
    const input = validReport();
    input.coverage.essentialObservationStatus = "incomplete";

    expect(() => parsePublicAuditPublishedReportV1(input)).toThrow("public_audit_published_report_invalid");
  });

  it("requires each data flow and identity attribution to cite matching public evidence and sources", () => {
    const unsupported = validReport();
    unsupported.dataFlows[0]!.recipient.organization!.evidenceRefs = [requestEvidenceId];
    expect(() => parsePublicAuditPublishedReportV1(unsupported)).toThrow("public_audit_published_report_invalid");

    const hostOnly = validReport();
    hostOnly.dataFlows[0]!.recipient.organization!.sourceRefs = [];
    expect(() => parsePublicAuditPublishedReportV1(hostOnly)).toThrow("public_audit_published_report_invalid");

    const noFlowEvidence = validReport();
    noFlowEvidence.dataFlows[0]!.evidenceRefs = [attributionEvidenceId];
    expect(() => parsePublicAuditPublishedReportV1(noFlowEvidence)).toThrow("public_audit_published_report_invalid");
  });

  it("rejects legal consequences without an accredited legal finding, primary source, or matching evidence", () => {
    const candidate = validReport();
    candidate.findings[0]!.status = "candidate";
    candidate.findings[0]!.certainty = "probable";
    candidate.score = {
      policyVersion: "public-audit-score-v1",
      rubricVersion: "public-audit-rubric-v1",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["evidence_uncertain"],
      severityCaps: [],
    };
    expect(() => parsePublicAuditPublishedReportV1(candidate)).toThrow("public_audit_published_report_invalid");

    const secondary = validReport();
    secondary.sources[0]!.kind = "independent_research";
    expect(() => parsePublicAuditPublishedReportV1(secondary)).toThrow("public_audit_published_report_invalid");

    const orphan = validReport();
    orphan.legalConsequences[0]!.findingId = "123e4567-e89b-42d3-a456-426614174199";
    expect(() => parsePublicAuditPublishedReportV1(orphan)).toThrow("public_audit_published_report_invalid");
  });

  it("rejects raw evidence, arbitrary text, orphan references, and host-only identity inference", () => {
    const raw = validReport();
    raw.evidence[0]!.cookieValue = "secret-cookie";
    expect(() => parsePublicAuditPublishedReportV1(raw)).toThrow("public_audit_published_report_invalid");

    const arbitrary = validReport();
    arbitrary.findings[0]!.pageText = "model output";
    expect(() => parsePublicAuditPublishedReportV1(arbitrary)).toThrow("public_audit_published_report_invalid");

    const orphan = validReport();
    orphan.findings[0]!.evidenceRefs = ["123e4567-e89b-42d3-a456-426614174199"];
    expect(() => parsePublicAuditPublishedReportV1(orphan)).toThrow("public_audit_published_report_invalid");

    const hostInferred = validReport();
    hostInferred.evidence = hostInferred.evidence.filter((evidence) => evidence.evidenceRef !== attributionEvidenceId);
    expect(() => parsePublicAuditPublishedReportV1(hostInferred)).toThrow("public_audit_published_report_invalid");
  });

  it("enforces stage ordering, canonical timestamps, and redirect destination continuity", () => {
    const badStage = validReport();
    [badStage.timeline[0], badStage.timeline[1]] = [badStage.timeline[1], badStage.timeline[0]];
    expect(() => parsePublicAuditPublishedReportV1(badStage)).toThrow("public_audit_published_report_invalid");

    const badTime = validReport();
    badTime.timeline[0]!.startedAt = "2026-12-10T12:00:00Z";
    expect(() => parsePublicAuditPublishedReportV1(badTime)).toThrow("public_audit_published_report_invalid");

    const badRedirect = validReport();
    badRedirect.finalHostname = "other.example.com";
    expect(() => parsePublicAuditPublishedReportV1(badRedirect)).toThrow("public_audit_published_report_invalid");
  });
});

function validReport(): TestReport {
  return {
    policyVersion: "public-audit-published-report-v1",
    reportId,
    runId: reportId,
    hostname: "audit.example.com",
    finalHostname: "audit.example.com",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: "public-audit-rubric-v1",
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: "confirmed_legal_violation",
    status: "complete",
    startedAt: at,
    completedAt: at,
    redirectChain: [],
    timeline: [
      { stage: "target_resolution", state: "complete", startedAt: at, completedAt: at },
      { stage: "navigation", state: "complete" },
      { stage: "capture", state: "complete" },
      { stage: "consent", state: "complete" },
      { stage: "deterministic_checks", state: "complete" },
      { stage: "luna_analysis", state: "complete" },
      { stage: "persistence", state: "complete" },
    ],
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [{ controlId: "DS-CONSENT-01", phase: "before_consent", observedAt: at, status: "observed", outcome: "fail", causeCode: null, evidenceRefs: [requestEvidenceId] }],
    findings: [{ findingId, findingCode: "tracking_before_consent", classification: "legal", phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed", evidenceRefs: [requestEvidenceId], sourceRefs: [lawRef], legalBasisRefs: [lawRef] }],
    score: { policyVersion: "public-audit-score-v1", rubricVersion: "public-audit-rubric-v1", state: "scored", value: 50, reasonCodes: [], severityCaps: [{ findingId, severity: "grave", maximum: 50 }] },
    factGroups: [{ factGroupRef: "fact-a", findingIds: [findingId], evidenceRefs: [requestEvidenceId] }],
    rubric: calculatePublicAuditRubricV1({
      essentialObservationStatus: "complete",
      findings: [{ findingId, findingCode: "tracking_before_consent", classification: "legal", phase: "before_consent", status: "accredited", severity: "grave", certainty: "confirmed", evidenceRefs: [requestEvidenceId], sourceRefs: [lawRef], legalBasisRefs: [lawRef] }],
      factGroups: [{ factGroupRef: "fact-a", findingIds: [findingId], evidenceRefs: [requestEvidenceId] }],
      evidenceRefs: [requestEvidenceId, attributionEvidenceId],
      sourceRefs: [lawRef, measurementRef],
    }),
    sources: [
      { sourceRef: lawRef, version: "eu-gdpr-v1", kind: "legal_primary", issuer: "European Union", title: "General Data Protection Regulation", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj", jurisdiction: "EU", language: "en", revision: "2016-05-04", license: "Official publication", retrievedAt: at, reviewedAt: at },
      { sourceRef: measurementRef, version: "auditor-network-v1", kind: "auditor_measurement", issuer: "Desarrollo Seguro", title: "Network measurement", url: "https://desarrolloseguro.org/methodology/network", jurisdiction: "ES", language: "es", revision: "v1", license: "Internal", retrievedAt: at, reviewedAt: at },
    ],
    evidence: [
      { evidenceRef: requestEvidenceId, type: "network", phase: "before_consent", observedAt: at, hostname: "analytics.example.com", resourceType: "script", scheme: "https", outcome: "completed", statusCode: 200, method: "GET", dataCategory: "cookie_identifier" },
      { evidenceRef: attributionEvidenceId, type: "entity_attribution", phase: "before_consent", observedAt: at, hostname: "analytics.example.com", attribute: "organization", value: "Example Analytics Ltd", sourceRefs: [measurementRef] },
    ],
    recipientObservationStatus: "observed",
    dataFlows: [{ phase: "before_consent", dataCategory: "cookie_identifier", destinationHostname: "analytics.example.com", evidenceRefs: [requestEvidenceId], certainty: "confirmed", recipient: { organization: { name: "Example Analytics Ltd", evidenceRefs: [attributionEvidenceId], sourceRefs: [measurementRef] } } }],
    legalConsequences: [{
      findingId,
      conductCode: "tracking_without_valid_consent",
      provisions: [{
        lawCode: "eu-gdpr",
        version: "eu-gdpr-v1",
        article: "6.1.a",
        classification: "infringement",
        competentAuthority: { code: "aepd", sourceRefs: [lawRef] },
        actionRouteCode: "ex_officio_or_complaint",
        sanction: { currency: "EUR", minimumAmount: 0, maximumAmount: 20_000_000, percentageOfTurnover: 4, conditionCodes: ["greater_of_fixed_or_turnover"] },
        sourceRefs: [lawRef],
        reviewedAt: at,
      }],
    }],
    coverage: { observedControlCount: 1, unobserved: [], essentialObservationStatus: "complete" },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
  };
}

function reverseObjectKeys(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(reverseObjectKeys);
  if (input === null || typeof input !== "object") return input;
  return Object.fromEntries(
    Object.entries(input).reverse().map(([key, value]) => [key, reverseObjectKeys(value)]),
  );
}
