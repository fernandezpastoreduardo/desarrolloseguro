import { calculatePublicAuditRubricV1 } from "@desarrolloseguro/core";

const STAGES = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence"] as const;

export function publicAuditPublishedReportFixture(input: {
  reportId?: string;
  hostname?: string;
  completedAt?: string;
} = {}): Record<string, unknown> {
  const reportId = input.reportId ?? "123e4567-e89b-42d3-a456-426614174200";
  const hostname = input.hostname ?? "audit.example.org";
  const completedAt = input.completedAt ?? "2026-12-10T12:00:00.000Z";
  const rubric = calculatePublicAuditRubricV1({
    essentialObservationStatus: "complete",
    findings: [],
    factGroups: [],
    evidenceRefs: [],
    sourceRefs: [],
  });

  return {
    policyVersion: "public-audit-published-report-v1",
    reportId,
    runId: reportId,
    hostname,
    finalHostname: hostname,
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    rubricVersion: rubric.rubricVersion,
    presentationCatalogVersion: "public-audit-published-copy-v1",
    summaryCode: "audit_complete",
    status: "complete",
    startedAt: completedAt,
    completedAt,
    redirectChain: [],
    timeline: STAGES.map((stage, index) => ({ stage, state: "complete", ...(index === 0 ? { startedAt: completedAt, completedAt } : {}) })),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [],
    findings: [],
    factGroups: [],
    score: {
      policyVersion: "public-audit-score-v1",
      rubricVersion: rubric.rubricVersion,
      state: "scored",
      value: rubric.score,
      reasonCodes: [],
      severityCaps: [],
    },
    rubric,
    sources: [],
    evidence: [],
    recipientObservationStatus: "none_observed",
    dataFlows: [],
    legalConsequences: [],
    coverage: { observedControlCount: 0, unobserved: [], essentialObservationStatus: "complete" },
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
  };
}
