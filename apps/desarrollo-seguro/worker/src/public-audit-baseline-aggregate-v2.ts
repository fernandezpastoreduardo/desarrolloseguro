import {
  PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1,
  PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
  PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
  PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
  createPublicAuditCausalValidationV1,
  evaluatePublicAuditDnsNonPublicFindingV1,
  evaluatePublicAuditHttpServerErrorFindingV1,
  evaluatePublicAuditSecurityHeaderFindingsV1,
  evaluatePublicAuditTlsCertificateFindingV1,
  type PublicAuditCaptureCaptureCauseV2,
  type PublicAuditFindingV1,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import {
  createPublicAuditBaselineCaptureBundleV2,
  type PublicAuditBaselineCaptureInputV2,
} from "./public-audit-baseline-capture-bundle-v2.js";
import { evaluatePublicAuditLegalFindingsV2 } from "./public-audit-legal-findings-v2.js";
import { projectIdentifierTransmissionEvidenceV2 } from "./public-audit-identifier-transmission-evidence-projector-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import { composePublicAuditRunV2, type PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";
import { composePublicAuditReportV2 } from "./public-audit-report-composer-v2.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";

export type PublicAuditBaselineAggregateInputV2 = {
  capture: PublicAuditBaselineCaptureInputV2;
  reportId: string;
  startedAt: string;
  completedAt: string;
  /** Returns a fresh UUIDv4 for correlating navigation events and findings. */
  createId(): string;
  /** Closed cause of the capture stage when a capture source (the browser) did not complete; defaults to unreached. */
  captureCauseCode?: PublicAuditCaptureCaptureCauseV2;
  /** Nota V3 (T5b). Ausente o apagada, el informe no cambia. */
  scoreV3?: PublicAuditScoreV3PublicationOption;
};

const UNREACHED = "capture_observation_incomplete";
const PROFILE_VERSION = "public-audit-v1";
const RULES_VERSION = "public-audit-rules-v1";

/** Builds the validated `{run, captureFacts, report}` aggregate of an unscored, network-only (incomplete) V2 report. */
export function assemblePublicAuditBaselineAggregateV2(input: PublicAuditBaselineAggregateInputV2) {
  const { capture } = input;
  const bundle = createPublicAuditBaselineCaptureBundleV2(capture);
  const navigationEvents = projectPublicAuditNavigationFactsToEventsV1({
    facts: bundle.navigationFacts, startedAt: input.startedAt, completedAt: input.completedAt, createId: input.createId,
  });
  const baselineObserved = capture.http.state === "observed";
  const checksComplete = [capture.dns, capture.tls, capture.http, capture.headers].every(({ state }) => state === "observed");
  const stages: PublicAuditRunV2["stages"] = [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "incomplete", causeCode: input.captureCauseCode ?? UNREACHED },
    { stage: "consent", state: "incomplete", causeCode: UNREACHED },
    checksComplete
      ? { stage: "deterministic_checks", state: "complete" }
      : { stage: "deterministic_checks", state: "incomplete", causeCode: "baseline_source_unavailable" },
    { stage: "luna_analysis", state: "skipped", causeCode: UNREACHED },
    { stage: "persistence", state: "complete" },
  ];
  const composeRun = (sources: PublicAuditRunV2["sources"]): PublicAuditRunComposerV2Result => composePublicAuditRunV2({
    bundle,
    navigationEvents,
    runId: capture.runId,
    hostname: capture.requestedHostname,
    startedAt: input.startedAt,
    completedAt: input.completedAt,
    status: "incomplete",
    profileVersion: PROFILE_VERSION,
    deterministicRulesVersion: RULES_VERSION,
    lunaModelVersion: null,
    stages,
    consentStates: {
      before_consent: baselineObserved ? "observed" : "unavailable",
      // Observed only with the rejected browser checkpoint; the consent stage stays incomplete (accept/withdraw missing).
      rejected: capture.browserAfterReject === undefined ? "unavailable" : "observed",
      accepted: "unavailable", withdrawn: "unavailable",
    },
    sources,
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: UNREACHED }],
      essentialObservationStatus: "incomplete",
    },
  });
  // Findings are derived only from the measured facts of the run itself; never from the capture input.
  // Measurements do not depend on the declared sources, so a second composition only adds the legal source.
  const measuredComposition = composeRun([]);
  const legal = evaluatePublicAuditLegalFindingsV2(
    measuredComposition.run,
    input.createId,
    projectIdentifierTransmissionEvidenceV2(measuredComposition.captureFacts),
  );
  // The run declares only the reference and version of each source; the report carries the full catalog entry.
  const runComposition = legal.sources.length === 0
    ? measuredComposition
    : composeRun(legal.sources.map(({ sourceRef, version }) => ({ sourceRef, version })));
  const measuredRun = runComposition.run as PublicAuditRunV2;
  const tlsFinding = evaluatePublicAuditTlsCertificateFindingV1(measuredRun, input.createId());
  const headerFindings = evaluatePublicAuditSecurityHeaderFindingsV1(measuredRun, input.createId);
  const serverErrorFinding = evaluatePublicAuditHttpServerErrorFindingV1(measuredRun, input.createId());
  const dnsFinding = evaluatePublicAuditDnsNonPublicFindingV1(measuredRun, input.createId());
  const findings = [
    ...(dnsFinding ? [dnsFinding] : []), ...(tlsFinding ? [tlsFinding] : []), ...(serverErrorFinding ? [serverErrorFinding] : []),
    ...headerFindings, ...legal.findings,
  ];
  const factGroups = [
    ...(tlsFinding ? [{
      factGroupRef: `tls-certificate-${tlsFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_TLS_CERTIFICATE_RULE_V1,
      findingIds: [tlsFinding.findingId],
      evidenceRefs: tlsFinding.evidenceRefs,
    }] : []),
    ...(dnsFinding ? [{
      factGroupRef: `dns-no-public-address-${dnsFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_DNS_NON_PUBLIC_RULE_V1,
      findingIds: [dnsFinding.findingId],
      evidenceRefs: dnsFinding.evidenceRefs,
    }] : []),
    ...(serverErrorFinding ? [{
      factGroupRef: `http-server-error-${serverErrorFinding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_HTTP_SERVER_ERROR_RULE_V1,
      findingIds: [serverErrorFinding.findingId],
      evidenceRefs: serverErrorFinding.evidenceRefs,
    }] : []),
    ...headerFindings.map((finding) => ({
      factGroupRef: `security-header-${finding.findingId}`,
      causalRuleRef: PUBLIC_AUDIT_SECURITY_HEADER_RULE_V1,
      findingIds: [finding.findingId],
      evidenceRefs: finding.evidenceRefs,
    })),
    ...legal.factGroups,
  ];
  const { run, report } = composePublicAuditReportV2({
    runComposition,
    reportId: input.reportId,
    ...(capture.legitimateInterestOptions === undefined ? {} : { legitimateInterestOptions: capture.legitimateInterestOptions }),
    ...(capture.performanceMeasurements === undefined ? {} : { performanceMeasurements: capture.performanceMeasurements }),
    ...(input.scoreV3 === undefined ? {} : { scoreV3: input.scoreV3 }),
    findings,
    modelAdvisories: [],
    factGroups,
    sources: legal.sources,
    legalConsequences: legal.legalConsequences,
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
    summaryCode: summaryCodeFor(findings),
  }, createPublicAuditCausalValidationV1());
  return { run, captureFacts: runComposition.captureFacts, report };
}

/**
 * Only accredited findings define the summary. An accredited legal violation is the summary whenever one exists; the
 * other accredited findings never downgrade it. Candidates (pending legal review) never change the summary.
 */
function summaryCodeFor(findings: readonly PublicAuditFindingV1[]) {
  const accredited = findings.filter(({ status }) => status === "accredited");
  if (accredited.some(({ classification, certainty }) => classification === "legal" && certainty === "confirmed")) {
    return "confirmed_legal_violation" as const;
  }
  return accredited.length > 0 ? "accredited_findings" as const : "audit_incomplete" as const;
}
