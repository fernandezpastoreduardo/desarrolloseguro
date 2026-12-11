import { calculatePublicAuditRubricV1 } from "@desarrolloseguro/core";

const STAGES = ["target_resolution", "navigation", "capture", "consent", "deterministic_checks", "luna_analysis", "persistence"] as const;

export function publicAuditPublishedReportFixture(input: {
  reportId?: string;
  hostname?: string;
  completedAt?: string;
  status?: "complete" | "incomplete";
} = {}): Record<string, unknown> {
  const reportId = input.reportId ?? "123e4567-e89b-42d3-a456-426614174200";
  const hostname = input.hostname ?? "audit.example.org";
  const completedAt = input.completedAt ?? "2026-12-10T12:00:00.000Z";
  const status = input.status ?? "complete";
  const isComplete = status === "complete";
  const rubric = calculatePublicAuditRubricV1({
    essentialObservationStatus: isComplete ? "complete" : "incomplete",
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
    summaryCode: isComplete ? "audit_complete" : "audit_incomplete",
    status,
    startedAt: completedAt,
    completedAt,
    redirectChain: [],
    timeline: STAGES.map((stage, index) => ({
      stage,
      state: !isComplete && stage === "capture" ? "incomplete" : "complete",
      ...(!isComplete && stage === "capture" ? { causeCode: "browser_runtime_unavailable" } : {}),
      ...(index === 0 ? { startedAt: completedAt, completedAt } : {}),
    })),
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    observations: [],
    findings: [],
    factGroups: [],
    score: isComplete
      ? {
          policyVersion: "public-audit-score-v1",
          rubricVersion: rubric.rubricVersion,
          state: "scored",
          value: rubric.score,
          reasonCodes: [],
          severityCaps: [],
        }
      : {
          policyVersion: "public-audit-score-v1",
          rubricVersion: rubric.rubricVersion,
          state: "not_evaluable",
          value: null,
          reasonCodes: ["essential_observation_incomplete"],
          severityCaps: [],
        },
    rubric,
    sources: [],
    evidence: [],
    recipientObservationStatus: isComplete ? "none_observed" : "unknown",
    dataFlows: [],
    legalConsequences: [],
    coverage: {
      observedControlCount: 0,
      unobserved: [],
      essentialObservationStatus: isComplete ? "complete" : "incomplete",
    },
    diagnostics: {
      policyVersion: "public-audit-diagnostics-v1",
      diagnostics: isComplete ? [] : [{
        stage: "capture",
        code: "browser_runtime_unavailable",
        effect: "stage_failed",
      }],
      limitations: [],
    },
    limitations: [],
  };
}
