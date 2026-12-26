import { describe, expect, it } from "vitest";
import { calculatePublicAuditRubricV2 } from "./public-audit-rubric-v2.js";
import {
  parsePublicAuditPublicReportV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditStoredReportV2,
} from "./public-audit-published-report-v2.js";
import type { PublicAuditRunV2 } from "./public-audit-run-v2.js";
import type { PublicAuditFindingV1 } from "./public-audit-findings-v1.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174220";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174229";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174221";
const EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174222";
const AT = "2026-12-11T10:00:00.000Z";
const RULE = "requested_url_unavailable_404_v1";

type TestReport = Record<string, unknown> & {
  status: string;
  finalHostname: string | null;
  finalScheme: "https" | null;
  summaryCode: string;
  findings: unknown[];
  modelAdvisories: unknown[];
  factGroups: Array<Record<string, unknown>>;
  timeline: Array<Record<string, unknown>>;
  coverage: { observedControlCount: number; essentialObservationStatus: string; unobserved: unknown[] };
  diagnostics: { policyVersion: string; diagnostics: unknown[]; limitations: unknown[] };
  score: Record<string, unknown>;
  rubric: Record<string, unknown>;
  navigationEvents: { requestedNavigations: unknown[]; [key: string]: unknown };
  deterministicMeasurements: { requestId: string; [key: string]: unknown };
};

describe("public audit published report v2", () => {
  it("SEC4P: el parser acepta public-audit-rubric-v3 y recalcula con la versión escrita; v2 no cambia y una versión desconocida se rechaza", () => {
    const { report } = validReport();
    const v2 = parsePublicAuditPublicReportV2(report);
    const v3Report = {
      ...report,
      rubricVersion: "public-audit-rubric-v3",
      rubric: { ...(report.rubric as Record<string, unknown>), rubricVersion: "public-audit-rubric-v3" },
      score: { ...(report.score as Record<string, unknown>), rubricVersion: "public-audit-rubric-v3" },
    };
    const v3 = parsePublicAuditPublicReportV2(v3Report);

    expect(v2.rubricVersion).toBe("public-audit-rubric-v2");
    expect(v3.rubricVersion).toBe("public-audit-rubric-v3");
    expect(v3.score.value).toBe(v2.score.value);
    expect(() => parsePublicAuditPublicReportV2({ ...v3Report, rubricVersion: "public-audit-rubric-v9" })).toThrow();
  });

  it("parses the public DTO without sidecars and verifies public arithmetic and references", () => {
    const { report } = validReport();
    const parsed = parsePublicAuditPublicReportV2(report);

    expect(parsed.reportId).toBe(REPORT_ID);
    expect(parsed.rubricVersion).toBe("public-audit-rubric-v2");
    expect(parsed.rubric.rubricVersion).toBe("public-audit-rubric-v2");
    expect(parsed.factGroups[0]?.causalRuleRef).toBe(RULE);
    expect(parsed.score).toMatchObject({ state: "scored", value: 92 });
    expect(() => parsePublicAuditPublicReportV2({ ...report, run: {} })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...report, captureFacts: {} })).toThrow();
  });

  it("reads historical V2 reports without advisories as an empty advisory list", () => {
    const { report, run } = validReport();
    const historical = structuredClone(report);
    delete (historical as Record<string, unknown>).modelAdvisories;

    expect(parsePublicAuditPublicReportV2(historical).modelAdvisories).toEqual([]);
    expect(parsePublicAuditPublishedReportV2(historical, context(run)).modelAdvisories).toEqual([]);
    expect(parsePublicAuditStoredReportV2(historical, { run, causalRuleRefs: [RULE] }).modelAdvisories).toEqual([]);
  });

  it("reads the optional initial legitimate-interest fact (F0) in both parsers and keeps reports without it unchanged", () => {
    const { report, run } = validReport();
    const fact = { phase: "F0", blockTitle: "Título aprobado", text: "Texto aprobado del hecho inicial." };
    const withFact = { ...structuredClone(report), legitimateInterestOptions: fact };

    expect(parsePublicAuditPublicReportV2(withFact).legitimateInterestOptions).toEqual(fact);
    expect(parsePublicAuditPublishedReportV2(withFact, context(run)).legitimateInterestOptions).toEqual(fact);
    expect(parsePublicAuditStoredReportV2(withFact, { run, causalRuleRefs: [RULE] }).legitimateInterestOptions).toEqual(fact);
    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("legitimateInterestOptions");
  });

  it("rejects a legitimate-interest fact that is not exactly the F0 text shape", () => {
    const { report } = validReport();
    const base = { phase: "F0", blockTitle: "Título", text: "Texto" };
    for (const bad of [
      { ...base, phase: "F1" },
      { ...base, extra: "valor" },
      { phase: "F0", blockTitle: "Título" },
      { ...base, text: "" },
      { ...base, text: "x".repeat(1001) },
    ]) {
      expect(() => parsePublicAuditPublicReportV2({ ...report, legitimateInterestOptions: bad })).toThrow();
    }
  });

  it("keeps reports without performance measurements identical and reads the optional field in both parsers", () => {
    const { report, run } = validReport();
    const rows = [
      {
        evidenceRef: EVIDENCE_ID, profile: "mobile", throttling: "mobile_slow_4g_cpu4x", status: "measured",
        observedAt: AT,
        metrics: { fcpMs: 1800, lcpMs: 2500, tbtMs: 200, cls: 0.1, ttfbMs: 800, transferBytes: 1600000 },
        score: 90, scoringVersion: "scan-performance-v1",
      },
      {
        evidenceRef: EVIDENCE_ID, profile: "desktop", throttling: "none", status: "not_measured_budget",
        observedAt: AT,
        metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null },
        score: null, scoringVersion: "scan-performance-v1",
      },
    ];
    const withRows = { ...structuredClone(report), performanceMeasurements: rows };

    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("performanceMeasurements");
    expect(parsePublicAuditPublicReportV2(withRows).performanceMeasurements).toEqual(rows);
    expect(parsePublicAuditPublishedReportV2(withRows, context(run)).performanceMeasurements).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(withRows, { run, causalRuleRefs: [RULE] }).performanceMeasurements).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(report, { run, causalRuleRefs: [RULE] })).not.toHaveProperty("performanceMeasurements");
  });

  it("accepts optional accessibility rows only when present and keeps them in both parsers", () => {
    const { report, run } = validReport();
    const codes = [
      "language_not_declared", "page_title_missing", "image_text_alternative_missing",
      "form_field_name_missing", "link_or_button_name_missing", "viewport_zoom_restricted",
    ];
    const rows = ["mobile", "desktop"].map((profile) => ({
      measurementVersion: "public-audit-accessibility-measurement-v1",
      referenceVersion: "wcag-2.2-a-aa",
      profile,
      status: "measured",
      observedAt: AT,
      noIssuesPublished: true,
      checks: codes.map((code) => ({
        code,
        state: "no_issue_published",
        variant: code === "image_text_alternative_missing" ? "text_alternative" : null,
        counts: null,
      })),
    }));
    const withRows = { ...structuredClone(report), accessibilityMeasurements: rows };

    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("accessibilityMeasurements");
    expect(parsePublicAuditPublicReportV2(withRows).accessibilityMeasurements).toEqual(rows);
    expect(parsePublicAuditPublishedReportV2(withRows, context(run)).accessibilityMeasurements).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(withRows, { run, causalRuleRefs: [RULE] }).accessibilityMeasurements).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(report, { run, causalRuleRefs: [RULE] })).not.toHaveProperty("accessibilityMeasurements");
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), accessibilityMeasurements: [rows[0]] })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), accessibilityMeasurements: [rows[0], { ...rows[1], score: 90 }] })).toThrow();
  });

  it("rejects performance measurements that break the row contract in both parsers", () => {
    const { report, run } = validReport();
    const valid = {
      evidenceRef: EVIDENCE_ID, profile: "desktop", throttling: "none", status: "not_measured_failed",
      observedAt: AT,
      metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null },
      score: null, scoringVersion: "scan-performance-v1",
    };
    const mobile = { ...valid, profile: "mobile", throttling: "mobile_slow_4g_cpu4x" };
    const badSets: unknown[] = [
      [valid],
      [valid, { ...valid }],
      [valid, { ...mobile, url: "https://example.test/subrecurso.js" }],
      [valid, { ...mobile, status: "measured" }],
      [valid, { ...mobile, evidenceRef: "123e4567-e89b-42d3-a456-426614174999" }],
    ];
    for (const bad of badSets) {
      const candidate = { ...structuredClone(report), performanceMeasurements: bad };
      expect(() => parsePublicAuditPublicReportV2(candidate)).toThrow();
      expect(() => parsePublicAuditPublishedReportV2(candidate, context(run))).toThrow();
      expect(() => parsePublicAuditStoredReportV2(candidate, { run, causalRuleRefs: [RULE] })).toThrow();
    }
  });

  it("preserves Luna advisories as referenced, non-scoring report data", () => {
    const { report, run } = validReport();
    report.modelAdvisories = [{
      advisoryRef: "123e4567-e89b-42d3-a456-426614174224",
      category: "technical_behavior",
      summaryCode: "technical_result_requires_review",
      evidenceRefs: [EVIDENCE_ID],
      sourceRefs: [],
    }];
    const publicReport = parsePublicAuditPublicReportV2(report);
    const storedReport = parsePublicAuditStoredReportV2(report, { run, causalRuleRefs: [RULE] });
    const publishedReport = parsePublicAuditPublishedReportV2(report, context(run));

    for (const parsed of [publicReport, storedReport, publishedReport]) {
      expect(parsed.modelAdvisories).toEqual(report.modelAdvisories);
      expect(parsed.score.value).toBe(92);
      expect(parsed.rubric.groups[0]?.consequencePenalty).toBe(8);
    }

    const unreferenced = structuredClone(report);
    (unreferenced.modelAdvisories[0] as Record<string, unknown>).evidenceRefs = ["missing:evidence"];
    expect(() => parsePublicAuditPublicReportV2(unreferenced)).toThrow();
  });

  it("rejects malformed hosts, destinations, schemes, refs and excessive measurement rows", () => {
    const { report } = validReport();
    expect(() => parsePublicAuditPublicReportV2({ ...report, hostname: "EXAMPLE.org" })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...report, finalHostname: {} })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...report, finalScheme: "ftp" })).toThrow();

    const invalidRef = structuredClone(report);
    invalidRef.factGroups[0]!.evidenceRefs = ["missing:evidence"];
    expect(() => parsePublicAuditPublicReportV2(invalidRef)).toThrow();

    const invalidMeasurement = structuredClone(report);
    (invalidMeasurement.deterministicMeasurements as unknown as { evidence: unknown[] }).evidence.push({ secret: "not-allowed" });
    expect(() => parsePublicAuditPublicReportV2(invalidMeasurement)).toThrow();
  });

  it("requires reportId and runId to be distinct for publish, stored and public parsing", () => {
    const { report, run } = validReport();
    const sameIdentity = structuredClone(report);
    sameIdentity.reportId = run.runId;

    expect(() => parsePublicAuditPublicReportV2(sameIdentity)).toThrow();
    expect(() => parsePublicAuditPublishedReportV2(sameIdentity, context(run))).toThrow();
    expect(() => parsePublicAuditStoredReportV2(sameIdentity, { run, causalRuleRefs: [RULE] })).toThrow();
  });

  it("parses a report correlated with a validated run and verified causal group", () => {
    const { report, run } = validReport();
    const parsed = parsePublicAuditPublishedReportV2(report, context(run));

    expect(parsed.policyVersion).toBe("public-audit-published-report-v2");
    expect(parsed.factGroups[0]?.causalRuleRef).toBe(RULE);
    expect(parsed.score).toMatchObject({ state: "scored", value: 92 });
    expect(parsed.navigationEvents).toBe(run.navigationEvents);
  });

  it("rejects V1 payloads, extra fields, and nonmatching Run identifiers or target", () => {
    const { report, run } = validReport();
    expect(() => parsePublicAuditPublishedReportV2({ ...report, policyVersion: "public-audit-published-report-v1" }, context(run))).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...report, rubricVersion: "public-audit-rubric-v1" })).toThrow();
    expect(() => parsePublicAuditPublishedReportV2({ ...report, rubricVersion: "public-audit-rubric-v1" }, context(run))).toThrow();
    expect(() => parsePublicAuditPublishedReportV2({ ...report, rawEvidence: "secret" }, context(run))).toThrow();
    expect(() => parsePublicAuditPublishedReportV2({ ...report, runId: "123e4567-e89b-42d3-a456-426614174299" }, context(run))).toThrow();
    expect(() => parsePublicAuditPublishedReportV2({ ...report, finalHostname: "other.example.org" }, context(run))).toThrow();
  });

  it("requires exact Run navigation and measurement projections", () => {
    const { report, run } = validReport();
    const changedNavigation = structuredClone(report);
    changedNavigation.navigationEvents.requestedNavigations.push({ unexpected: true });
    expect(() => parsePublicAuditPublishedReportV2(changedNavigation, context(run))).toThrow();

    const changedMeasurement = structuredClone(report);
    changedMeasurement.deterministicMeasurements.requestId = "123e4567-e89b-42d3-a456-426614174299";
    expect(() => parsePublicAuditPublishedReportV2(changedMeasurement, context(run))).toThrow();
  });

  it("ignores object key insertion order when comparing Run/report projections", () => {
    const { report, run } = validReport();
    const reordered = structuredClone(report);
    reordered.navigationEvents = reverseObjectKeyOrder(report.navigationEvents) as TestReport["navigationEvents"];

    expect(parsePublicAuditPublishedReportV2(reordered, context(run)).runId).toBe(run.runId);
  });

  it("recalculates the rubric and checks ScoreV2 against it", () => {
    const { report, run } = validReport();
    const wrongScore = structuredClone(report);
    wrongScore.score.value = 100;
    expect(() => parsePublicAuditPublishedReportV2(wrongScore, context(run))).toThrow();

    const wrongRubric = structuredClone(report);
    wrongRubric.rubric.score = 100;
    expect(() => parsePublicAuditPublishedReportV2(wrongRubric, context(run))).toThrow();
  });

  it("recalculates the distribution penalty and rejects a tampered distribution result", () => {
    const { report, run } = validReport();
    (report.findings[0] as unknown as PublicAuditFindingV1).classification = "privacy";
    report.factGroups[0]!.scaleBasis = "tracking_or_data_distribution";
    report.factGroups[0]!.verifiedOrganizations = [
      { organizationRef: "org-a", evidenceRefs: [EVIDENCE_ID] },
      { organizationRef: "org-b", evidenceRefs: [EVIDENCE_ID] },
    ];
    const rubric = calculatePublicAuditRubricV2({
      essentialObservationStatus: "complete",
      findings: report.findings as unknown as PublicAuditFindingV1[],
      factGroups: report.factGroups.map((group) => {
        const { causalRuleRef, ...arithmeticGroup } = group;
        void causalRuleRef;
        return arithmeticGroup;
      }) as never,
      evidenceRefs: [EVIDENCE_ID], sourceRefs: [],
    });
    report.rubric = rubric;
    report.score.value = rubric.score;
    expect(rubric.groups[0]).toMatchObject({ distributionPenalty: 2, verifiedOrganizationCount: 2 });
    expect(parsePublicAuditPublishedReportV2(report, context(run)).rubric.groups[0]?.distributionPenalty).toBe(2);

    const tampered = structuredClone(report);
    (tampered.rubric as unknown as { groups: Array<Record<string, unknown>> }).groups[0]!.distributionPenalty = 0;
    expect(() => parsePublicAuditPublishedReportV2(tampered, context(run))).toThrow();
  });

  it("preserves accredited legal critical severity and the 39-point cap in both parsers", () => {
    const { report, run } = validReport();
    const finding = report.findings[0] as unknown as PublicAuditFindingV1;
    finding.findingCode = "tracking_before_consent";
    finding.classification = "legal";
    finding.severity = "critical";
    finding.sourceRefs = ["eu-gdpr"];
    finding.legalBasisRefs = ["eu-gdpr"];
    report.summaryCode = "confirmed_legal_violation";
    const source = {
      sourceRef: "eu-gdpr", version: "eu-gdpr-v1", kind: "legal_primary", issuer: "European Union",
      title: "General Data Protection Regulation", url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
      jurisdiction: "EU", language: "en", revision: "2016-05-04", license: "Official publication",
      retrievedAt: AT, reviewedAt: AT,
    };
    (report.sources as unknown[]).push(source);
    run.sources = [{ sourceRef: "eu-gdpr", version: "eu-gdpr-v1" }];
    report.legalConsequences = [{
      findingId: FINDING_ID, conductCode: "tracking_without_valid_consent", provisions: [{
        lawCode: "eu-gdpr", version: "eu-gdpr-v1", article: "6.1.a", classification: "infringement",
        competentAuthority: { code: "aepd", sourceRefs: ["eu-gdpr"] },
        actionRouteCode: "ex_officio_or_complaint",
        sanction: { currency: "EUR", minimumAmount: 0, maximumAmount: 20_000_000, percentageOfTurnover: 4,
          conditionCodes: ["greater_of_fixed_or_turnover"] },
        sourceRefs: ["eu-gdpr"], reviewedAt: AT,
      }],
    }];
    const rubric = calculatePublicAuditRubricV2({
      essentialObservationStatus: "complete", findings: [finding],
      factGroups: [{ factGroupRef: "fact-group-404", findingIds: [FINDING_ID], evidenceRefs: [EVIDENCE_ID] }],
      evidenceRefs: [EVIDENCE_ID], sourceRefs: ["eu-gdpr"],
    });
    report.rubric = rubric;
    report.score.value = rubric.score;
    report.score.severityCaps = [{ factGroupRef: "fact-group-404", severity: "critical", maximum: 39 }];

    const fromPublicDto = parsePublicAuditPublicReportV2(report);
    const fromRun = parsePublicAuditPublishedReportV2(report, context(run));
    for (const parsed of [fromPublicDto, fromRun]) {
      expect(parsed.findings[0]).toMatchObject({ classification: "legal", severity: "critical" });
      expect(parsed.rubric.groups[0]).toMatchObject({ severity: "critical", consequencePenalty: 61 });
      expect(parsed.score).toMatchObject({ state: "scored", value: 39,
        severityCaps: [{ factGroupRef: "fact-group-404", severity: "critical", maximum: 39 }] });
    }
  });

  it("fails closed when the injected causal validator rejects an accredited group", () => {
    const { report, run } = validReport();
    expect(() => parsePublicAuditPublishedReportV2(report, context(run, () => false))).toThrow();
  });

  it("preserves a missing common destination without inventing a numeric score", () => {
    const { report, run } = validReport();
    report.status = "incomplete";
    report.finalHostname = null;
    report.finalScheme = null;
    report.summaryCode = "audit_incomplete";
    report.findings = [];
    report.factGroups = [];
    report.timeline[1] = { stage: "navigation", state: "incomplete", causeCode: "http_request_failed", diagnosticCode: "assessment_incomplete" };
    report.coverage.essentialObservationStatus = "incomplete";
    report.coverage.unobserved = [{
      controlId: "DS-HTTP-01", stage: "navigation", causeCode: "http_request_failed", diagnosticCode: "assessment_incomplete",
    }];
    report.diagnostics.diagnostics = [{
      stage: "navigation", code: "assessment_incomplete", effect: "coverage_gap", controlId: "DS-HTTP-01",
    }];
    report.score = {
      policyVersion: "public-audit-score-v2",
      rubricVersion: "public-audit-rubric-v2",
      state: "not_evaluable",
      value: null,
      reasonCodes: ["essential_observation_incomplete"],
      severityCaps: [],
    };
    report.rubric = calculatePublicAuditRubricV2({
      essentialObservationStatus: "incomplete", findings: [], factGroups: [], evidenceRefs: [EVIDENCE_ID], sourceRefs: [],
    });
    run.status = "incomplete";
    run.finalHostname = null;
    run.finalScheme = null;
    run.stages[1] = { stage: "navigation", state: "incomplete", causeCode: "http_request_failed" };
    run.coverage.essentialObservationStatus = "incomplete";
    run.coverage.unobserved = [{
      controlId: "DS-HTTP-01", stage: "navigation", causeCode: "http_request_failed",
    }];

    expect(parsePublicAuditPublishedReportV2(report, context(run))).toMatchObject({
      finalHostname: null,
      finalScheme: null,
      status: "incomplete",
      score: { state: "not_evaluable", value: null },
    });
    const changedTechnicalCause = structuredClone(report);
    changedTechnicalCause.timeline[1]!.causeCode = "capture_timeout";
    expect(() => parsePublicAuditPublishedReportV2(changedTechnicalCause, context(run))).toThrow();
    const changedDiagnostic = structuredClone(report);
    changedDiagnostic.timeline[1]!.diagnosticCode = "http_request_failed";
    expect(() => parsePublicAuditPublishedReportV2(changedDiagnostic, context(run))).toThrow();
    const unsafeTechnicalCause = structuredClone(report);
    unsafeTechnicalCause.timeline[1]!.causeCode = "token secret";
    expect(() => parsePublicAuditPublishedReportV2(unsafeTechnicalCause, context(run))).toThrow();
  });

  it("requires the registered rule and citations to resolve within the report", () => {
    const { report, run } = validReport();
    const unknownRule = structuredClone(report);
    unknownRule.factGroups[0]!.causalRuleRef = "not_registered_v1";
    expect(() => parsePublicAuditPublishedReportV2(unknownRule, context(run))).toThrow();

    const orphanEvidence = structuredClone(report);
    orphanEvidence.factGroups[0]!.evidenceRefs = ["missing:evidence"];
    expect(() => parsePublicAuditPublishedReportV2(orphanEvidence, context(run))).toThrow();
  });

  it("revalidates persisted structure without replaying admission-dependent causal checks", () => {
    const { report, run } = validReport();
    expect(() => parsePublicAuditPublishedReportV2(report, context(run, () => false))).toThrow();

    expect(parsePublicAuditStoredReportV2(report, { run, causalRuleRefs: [RULE] })).toMatchObject({
      reportId: report.reportId,
      factGroups: report.factGroups,
    });

    const invalidReference = structuredClone(report);
    invalidReference.factGroups[0]!.evidenceRefs = ["missing:evidence"];
    expect(() => parsePublicAuditStoredReportV2(invalidReference, { run, causalRuleRefs: [RULE] })).toThrow();
  });

  it("accepts the optional visual recognition row only when present and keeps it in every parser", () => {
    const { report, run } = validReport();
    const rows = [{
      measurementVersion: "public-audit-luna-vision-measurement-v1",
      profile: "desktop",
      criteriaVersion: "v1",
      method: "ai_assisted_visual_recognition",
      observedAt: AT,
      state: "absent",
      reasonCode: "no_consent_mechanism_visible",
    }];
    const withRows = { ...structuredClone(report), visualRecognitionMeasurements: rows };

    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("visualRecognitionMeasurements");
    expect(parsePublicAuditPublicReportV2(withRows).visualRecognitionMeasurements).toEqual(rows);
    expect(parsePublishedWithRows(withRows, run)).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(withRows, { run, causalRuleRefs: [RULE] }).visualRecognitionMeasurements).toEqual(rows);
    expect(parsePublicAuditStoredReportV2(report, { run, causalRuleRefs: [RULE] })).not.toHaveProperty("visualRecognitionMeasurements");
    expect(() => parsePublicAuditPublicReportV2({
      ...structuredClone(report),
      visualRecognitionMeasurements: [{ ...rows[0], reasonCode: "capture_failed" }],
    })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({
      ...structuredClone(report),
      visualRecognitionMeasurements: [{ ...rows[0], profile: "mobile" }],
    })).toThrow();
  });

  it("keeps pre-MVP reports valid without consentStage or scoreV3 and keeps those keys absent", () => {
    const { report, run } = validReport();
    const historical = structuredClone(report);

    expect(parsePublicAuditPublicReportV2(historical)).not.toHaveProperty("consentStage");
    expect(parsePublicAuditPublicReportV2(historical)).not.toHaveProperty("scoreV3");
    expect(parsePublicAuditPublishedReportV2(historical, context(run))).not.toHaveProperty("scoreV3");
    expect(parsePublicAuditStoredReportV2(historical, { run, causalRuleRefs: [RULE] })).not.toHaveProperty("consentStage");
  });

  it("reads the optional consentStage and scoreV3 fields in every parser and returns them unchanged", () => {
    const { report, run } = validReport();
    const consentStage = { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" };
    const scoreV3 = {
      score: 84, unavailableReason: null, appliedCap: null, coverage: 100, completeness: "complete", provisional: false,
      resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: null,
    };
    const withFields = { ...structuredClone(report), consentStage, scoreV3 };

    expect(parsePublicAuditPublicReportV2(withFields)).toMatchObject({ consentStage, scoreV3 });
    expect(parsePublicAuditPublishedReportV2(withFields, context(run))).toMatchObject({ consentStage, scoreV3 });
    expect(parsePublicAuditStoredReportV2(withFields, { run, causalRuleRefs: [RULE] })).toMatchObject({ consentStage, scoreV3 });
    expect(parsePublicAuditPublicReportV2(withFields).score).toMatchObject({ state: "scored", value: 92 });
  });

  it("reads the optional consentNotice field in every parser and keeps reports without it identical", () => {
    const { report, run } = validReport();
    const consentNotice = {
      version: 1, visible: "yes", appearedAfterMs: 900, observedMs: 6000, visibleWithoutScrolling: true,
      options: ["accept", "reject"], trackingOrder: "tracking_after_notice", loadsAgree: true,
    };
    const withNotice = { ...structuredClone(report), consentNotice };
    expect(parsePublicAuditPublicReportV2(withNotice)).toMatchObject({ consentNotice });
    expect(parsePublicAuditPublishedReportV2(withNotice, context(run))).toMatchObject({ consentNotice });
    expect(parsePublicAuditStoredReportV2(withNotice, { run, causalRuleRefs: [RULE] })).toMatchObject({ consentNotice });
    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("consentNotice");
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), consentNotice: { ...consentNotice, text: "x" } })).toThrow();
    expect(parsePublicAuditPublicReportV2(report)).not.toHaveProperty("pageLoadCauseCode");
    expect(parsePublicAuditPublicReportV2({ ...structuredClone(report), pageLoadCauseCode: "page_load_incomplete" }))
      .toMatchObject({ pageLoadCauseCode: "page_load_incomplete" });
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), pageLoadCauseCode: "capture_timeout" })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), pageLoadCauseCode: undefined })).toThrow();
  });

  it("F3-1: reads a stored report with a nine-key scoreV3 and one with dimensions in every parser", () => {
    const { report, run } = validReport();
    const legacy = {
      score: 84, unavailableReason: null, appliedCap: null, coverage: 100, completeness: "complete", provisional: false,
      resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: null,
    };
    const dimensions = { privacy: { status: "scored", score: 90 }, legal: { status: "scored", score: 78 }, performance: { status: "not_evaluated" } };
    const old = { ...structuredClone(report), scoreV3: legacy };
    const current = { ...structuredClone(report), scoreV3: { ...legacy, dimensions } };

    expect(parsePublicAuditStoredReportV2(old, { run, causalRuleRefs: [RULE] }).scoreV3).not.toHaveProperty("dimensions");
    expect(parsePublicAuditStoredReportV2(current, { run, causalRuleRefs: [RULE] }).scoreV3).toEqual({ ...legacy, dimensions });
    expect(parsePublicAuditPublicReportV2(current).scoreV3).toEqual({ ...legacy, dimensions });
    expect(parsePublicAuditPublishedReportV2(current, context(run)).scoreV3).toEqual({ ...legacy, dimensions });
    const invalid = { ...structuredClone(report), scoreV3: { ...legacy, dimensions: { ...dimensions, legal: { status: "scored" } } } };
    expect(() => parsePublicAuditStoredReportV2(invalid, { run, causalRuleRefs: [RULE] })).toThrow();
  });

  it("DIC40D: reads an optional scoreV4 block in every parser; without it the parsed output is unchanged", () => {
    const { report, run } = validReport();
    const plain = parsePublicAuditPublicReportV2(structuredClone(report));
    expect(JSON.stringify(parsePublicAuditPublicReportV2(structuredClone(report)))).toBe(JSON.stringify(plain));
    expect(plain).not.toHaveProperty("scoreV4");

    const dimensions = {
      privacy: { status: "scored", score: 50 }, legal: { status: "scored", score: 100 },
      performance: { status: "scored", score: 90 }, security: { status: "scored", score: 80 },
    };
    const scoreV4 = {
      rubricVersion: "public-audit-rubric-v4", score: 78, unavailableReason: null, appliedCap: null, coverage: 100,
      provisional: false, resolvedChecks: 3, totalChecks: 3, appliedCapFindingRef: null, dimensions,
    };
    const withV4 = { ...structuredClone(report), scoreV4 };

    expect(parsePublicAuditPublicReportV2(withV4)).toMatchObject({ scoreV4 });
    expect(parsePublicAuditPublishedReportV2(withV4, context(run))).toMatchObject({ scoreV4 });
    expect(parsePublicAuditStoredReportV2(withV4, { run, causalRuleRefs: [RULE] })).toMatchObject({ scoreV4 });

    // Coherencia con el cálculo: la nota publicada debe reproducirse desde las dimensiones (E1: 77,5 → 78).
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), scoreV4: { ...scoreV4, score: 77 } })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), scoreV4: { ...scoreV4, dimensions: { ...dimensions, legal: { status: "scored" } } } })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), scoreV4: { ...scoreV4, rubricVersion: "public-audit-rubric-v9" } })).toThrow();
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(report), scoreV4: { ...scoreV4, sealAllowed: true } })).toThrow();
  });

  it("requires the appliedCapFindingRef of a capped scoreV3 to be a published finding in every parser", () => {
    const { report, run } = validReport();
    const capped = {
      score: 39, unavailableReason: null, appliedCap: 39, coverage: 100, completeness: "complete", provisional: false,
      resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: FINDING_ID,
    };
    const withFields = { ...structuredClone(report), scoreV3: capped };

    expect(parsePublicAuditPublicReportV2(withFields)).toMatchObject({ scoreV3: capped });
    expect(parsePublicAuditPublishedReportV2(withFields, context(run))).toMatchObject({ scoreV3: capped });
    expect(parsePublicAuditStoredReportV2(withFields, { run, causalRuleRefs: [RULE] })).toMatchObject({ scoreV3: capped });

    const unknownRef = { ...structuredClone(report), scoreV3: { ...capped, appliedCapFindingRef: "finding-not-published" } };
    expect(() => parsePublicAuditPublicReportV2(unknownRef)).toThrow();
    expect(() => parsePublicAuditPublishedReportV2(unknownRef, context(run))).toThrow();
    expect(() => parsePublicAuditStoredReportV2(unknownRef, { run, causalRuleRefs: [RULE] })).toThrow();
  });

  it("rejects invalid consentStage or scoreV3 values in the public and published parsers", () => {
    const { report, run } = validReport();
    const validScore = {
      score: 84, unavailableReason: null, appliedCap: null, coverage: 100, completeness: "complete", provisional: false,
      resolvedChecks: 5, totalChecks: 5, appliedCapFindingRef: null,
    };
    const invalidFields: Array<Record<string, unknown>> = [
      { consentStage: { status: "disabled", motive: "consent_control_located" } },
      { consentStage: { status: "applicable", motive: "texto libre" } },
      { consentStage: { status: "applicable", motive: "consent_control_located", url: "https://example.test" } },
      { scoreV3: { ...validScore, appliedCap: 40 } },
      { scoreV3: { ...validScore, sealAllowed: true } },
      { scoreV3: { ...validScore, score: 60, appliedCap: 39 } },
      { scoreV3: { ...validScore, resolvedChecks: 6 } },
      { scoreV3: { ...validScore, resolvedChecks: undefined } },
    ];
    for (const fields of invalidFields) {
      const candidate = { ...structuredClone(report), ...fields };
      expect(() => parsePublicAuditPublicReportV2(candidate)).toThrow();
      expect(() => parsePublicAuditPublishedReportV2(candidate, context(run))).toThrow();
      expect(() => parsePublicAuditStoredReportV2(candidate, { run, causalRuleRefs: [RULE] })).toThrow();
    }
  });
});

function parsePublishedWithRows(report: unknown, run: PublicAuditRunV2) {
  return parsePublicAuditPublishedReportV2(report, context(run)).visualRecognitionMeasurements;
}

function context(run: PublicAuditRunV2, validateCausalGroup: () => boolean = () => true) {
  return { run, causalRuleRefs: [RULE], validateCausalGroup };
}

function reverseObjectKeyOrder(input: unknown): unknown {
  if (Array.isArray(input)) return input.map(reverseObjectKeyOrder);
  if (typeof input !== "object" || input === null || Object.getPrototypeOf(input) !== Object.prototype) return input;
  return Object.fromEntries(Object.entries(input).reverse().map(([key, value]) => [key, reverseObjectKeyOrder(value)]));
}

function validReport(): { report: TestReport; run: PublicAuditRunV2 } {
  const navigationEvents = {
    navigationEventsVersion: "public-audit-navigation-events-v1",
    requestedNavigations: ["reject", "accept_withdraw"].map((branch, index) => ({
      navigationId: `123e4567-e89b-42d3-a456-42661417423${index}`,
      branch,
      phase: "before_consent",
      checkpoint: "initial",
      requestedDocumentHostname: "example.org",
      requestedDocumentStatusCode: 200,
      requestedDocumentObservedAt: AT,
      requestedDocumentScheme: "https",
      finalHostname: "example.org",
      finalScheme: "https",
    })),
    redirectChain: [],
    documentNavigations: [],
  };
  const deterministicMeasurements = {
    policyVersion: "public-audit-deterministic-measurements-v1",
    requestId: "123e4567-e89b-42d3-a456-426614174223",
    observations: [],
    evidence: [],
  };
  const stages = [
    "target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence",
  ].map((stage) => ({ stage, state: "complete" }));
  const consentStates = { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" };
  const run = {
    policyVersion: "public-audit-run-v2",
    runId: RUN_ID,
    hostname: "example.org",
    finalHostname: "example.org",
    finalScheme: "https",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-deterministic-rules-v1",
    lunaModelVersion: "gpt-6-luna",
    startedAt: AT,
    completedAt: AT,
    status: "complete",
    redirectChain: [],
    navigationEventsVersion: "public-audit-navigation-events-v1",
    navigationEvents,
    deterministicMeasurements,
    stages,
    consentStates,
    sources: [],
    observations: [],
    coverage: { observedControlIds: [], unobserved: [], essentialObservationStatus: "complete" },
  } as unknown as PublicAuditRunV2;

  const findings: PublicAuditFindingV1[] = [{
    findingId: FINDING_ID,
    findingCode: "requested_url_unavailable_404",
    classification: "technical",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: [],
    legalBasisRefs: [],
  }];
  const groups = [{
    factGroupRef: "fact-group-404",
    causalRuleRef: RULE,
    findingIds: [FINDING_ID],
    evidenceRefs: [EVIDENCE_ID],
  }];
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete",
    findings,
    factGroups: groups.map((group) => {
      const { causalRuleRef, ...arithmeticGroup } = group;
      void causalRuleRef;
      return arithmeticGroup;
    }),
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: [],
  });
  const report = {
    policyVersion: "public-audit-published-report-v2",
    reportId: REPORT_ID,
    runId: RUN_ID,
    hostname: "example.org",
    finalHostname: "example.org",
    finalScheme: "https",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-deterministic-rules-v1",
    rubricVersion: "public-audit-rubric-v2",
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: "accredited_findings",
    status: "complete",
    startedAt: AT,
    completedAt: AT,
    redirectChain: [],
    timeline: stages.map(({ stage, state }) => ({ stage, state, startedAt: AT, completedAt: AT })),
    consentStates,
    observations: [],
    findings,
    modelAdvisories: [],
    causalGroupingVersion: "public-audit-fact-grouping-v1",
    factGroups: groups,
    score: {
      policyVersion: "public-audit-score-v2",
      rubricVersion: "public-audit-rubric-v2",
      state: "scored",
      value: 92,
      reasonCodes: [],
      severityCaps: [],
    },
    rubric,
    sources: [],
    evidence: [{
      evidenceRef: EVIDENCE_ID,
      type: "network",
      phase: "before_consent",
      observedAt: AT,
      hostname: "example.org",
      resourceType: "document",
      scheme: "https",
      outcome: "completed",
      statusCode: 404,
      method: "GET",
      dataCategory: "network_metadata",
    }],
    recipientObservationStatus: "unknown",
    dataFlows: [],
    legalConsequences: [],
    coverage: { observedControlCount: 0, unobserved: [], essentialObservationStatus: "complete" },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
    navigationEventsVersion: "public-audit-navigation-events-v1",
    navigationEvents,
    deterministicMeasurements,
  } as TestReport;
  return { report, run };
}
