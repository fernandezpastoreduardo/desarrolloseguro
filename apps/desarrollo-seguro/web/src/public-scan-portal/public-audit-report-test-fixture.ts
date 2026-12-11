import { calculatePublicAuditRubricV1 } from "@desarrolloseguro/core";

const stages = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence"] as const;
const REPORT_ID = "123e4567-e89b-42d3-a456-426614174200";
const FINDING_ID = "123e4567-e89b-42d3-a456-426614174201";
const EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174202";
const ATTRIBUTION_EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174203";
const timestamp = "2026-12-10T12:00:00.000Z";
const startedAt = "2026-12-10T11:58:00.000Z";

export function publicAuditReportFixture(
  mode: "complete" | "incomplete" | "failed" = "complete",
): Record<string, unknown> {
  const essentialObservationStatus = mode === "complete" ? "complete" : mode === "incomplete" ? "incomplete" : "failed";
  const hasFinding = mode === "complete";
  const findings = hasFinding ? [{
    findingId: FINDING_ID,
    findingCode: "analytics_before_choice",
    classification: "privacy",
    phase: "before_consent",
    status: "accredited",
    severity: "moderate",
    certainty: "confirmed",
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: ["auditor-measurement"],
    legalBasisRefs: [],
  }] : [];
  const factGroups = hasFinding ? [{
    factGroupRef: "tracking-before-consent",
    findingIds: [FINDING_ID],
    evidenceRefs: [EVIDENCE_ID],
  }] : [];
  const rubric = calculatePublicAuditRubricV1({
    essentialObservationStatus,
    findings: findings as never,
    factGroups,
    evidenceRefs: [EVIDENCE_ID],
    sourceRefs: ["auditor-measurement"],
  });
  const stageState = mode === "complete" ? "complete" : mode === "incomplete" ? "incomplete" : "failed";
  const causeCode = mode === "complete" ? undefined : "evidence_sanitization_failed";
  const diagnostics = mode === "complete" ? [] : [{
    stage: "capture",
    code: "evidence_sanitization_failed",
    effect: mode === "incomplete" ? "essential_observation_failed" : "stage_failed",
    ...(mode === "incomplete" ? { controlId: "DS-PRIV-01" } : {}),
  }, ...(mode === "failed" ? [
    { stage: "consent", code: "consent_control_unavailable", effect: "stage_failed" },
    { stage: "deterministic_checks", code: "source_unavailable", effect: "stage_failed" },
    { stage: "luna_analysis", code: "model_unavailable", effect: "stage_failed" },
    { stage: "persistence", code: "persistence_failed", effect: "stage_failed" },
  ] : [])];
  return {
    policyVersion: "public-audit-published-report-v1",
    reportId: REPORT_ID,
    runId: REPORT_ID,
    hostname: "example.org",
    finalHostname: "www.example.org",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: rubric.rubricVersion,
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: mode === "complete" ? "accredited_findings" : mode === "incomplete" ? "audit_incomplete" : "audit_failed",
    status: mode,
    startedAt,
    completedAt: timestamp,
    redirectChain: [{ fromHostname: "example.org", toHostname: "www.example.org", statusCode: 301 }],
    timeline: stages.map((stage, index) => {
      const state = stage === "capture" ? stageState : mode === "failed" && index > 2 ? "skipped" : "complete";
      return {
        stage,
        state,
        ...(state !== "complete" ? { causeCode: stage === "capture" ? causeCode : getFailedStageCause(stage) } : {}),
        ...(index === 0 ? { startedAt: timestamp, completedAt: timestamp } : {}),
      };
    }),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: hasFinding ? [{
      controlId: "DS-PRIV-01",
      phase: "before_consent",
      observedAt: timestamp,
      status: "observed",
      outcome: "fail",
      causeCode: null,
      evidenceRefs: [EVIDENCE_ID],
    }] : [],
    findings,
    factGroups,
    score: rubric.score === null
      ? { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "not_evaluable", value: null, reasonCodes: ["essential_observation_incomplete"], severityCaps: rubric.severityCaps }
      : { policyVersion: "public-audit-score-v1", rubricVersion: rubric.rubricVersion, state: "scored", value: rubric.score, reasonCodes: [], severityCaps: rubric.severityCaps },
    rubric,
    sources: [{
      sourceRef: "auditor-measurement",
      version: "auditor-measurement-v1",
      kind: "auditor_measurement",
      issuer: "Desarrollo Seguro",
      title: "Registro de observación de red",
      url: "https://desarrolloseguro.org/metodologia.html",
      jurisdiction: "GLOBAL",
      language: "es",
      revision: "1",
      license: "Proprietary",
      retrievedAt: timestamp,
      reviewedAt: timestamp,
    }],
    evidence: [{
      evidenceRef: EVIDENCE_ID,
      type: "network",
      phase: "before_consent",
      observedAt: timestamp,
      hostname: "analytics.example.net",
      resourceType: "script",
      scheme: "https",
      method: "GET",
      outcome: "completed",
      statusCode: 200,
      dataCategory: "network_metadata",
    }, {
      evidenceRef: ATTRIBUTION_EVIDENCE_ID,
      type: "entity_attribution",
      phase: "before_consent",
      observedAt: timestamp,
      hostname: "analytics.example.net",
      attribute: "organization",
      value: "Example Analytics Ltd",
      sourceRefs: ["auditor-measurement"],
    }],
    recipientObservationStatus: "observed",
    dataFlows: [{
      phase: "before_consent",
      dataCategory: "network_metadata",
      destinationHostname: "analytics.example.net",
      evidenceRefs: [EVIDENCE_ID],
      certainty: "confirmed",
      recipient: {
        organization: {
          name: "Example Analytics Ltd",
          evidenceRefs: [ATTRIBUTION_EVIDENCE_ID],
          sourceRefs: ["auditor-measurement"],
        },
      },
    }],
    legalConsequences: [],
    coverage: {
      observedControlCount: hasFinding ? 1 : 0,
      unobserved: mode === "incomplete" ? [{ controlId: "DS-PRIV-01", stage: "capture", causeCode: "evidence_sanitization_failed" }] : [],
      essentialObservationStatus,
    },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics, limitations: [] },
    limitations: ["no_real_submission"],
  };
}

function getFailedStageCause(stage: (typeof stages)[number]): string {
  return {
    target_resolution: "dns_resolution_failed",
    navigation: "http_request_failed",
    capture: "evidence_sanitization_failed",
    consent: "consent_control_unavailable",
    deterministic_checks: "source_unavailable",
    luna_analysis: "model_unavailable",
    persistence: "persistence_failed",
  }[stage];
}
