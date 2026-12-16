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
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import {
  createPublicAuditBaselineCaptureBundleV2,
  type PublicAuditBaselineCaptureInputV2,
} from "./public-audit-baseline-capture-bundle-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import { composePublicAuditRunV2 } from "./public-audit-run-composer-v2.js";
import { composePublicAuditReportV2 } from "./public-audit-report-composer-v2.js";

export type PublicAuditBaselineAggregateInputV2 = {
  capture: PublicAuditBaselineCaptureInputV2;
  reportId: string;
  startedAt: string;
  completedAt: string;
  /** Returns a fresh UUIDv4 for correlating navigation events. */
  createId(): string;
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
    { stage: "capture", state: "incomplete", causeCode: UNREACHED },
    { stage: "consent", state: "incomplete", causeCode: UNREACHED },
    checksComplete
      ? { stage: "deterministic_checks", state: "complete" }
      : { stage: "deterministic_checks", state: "incomplete", causeCode: "baseline_source_unavailable" },
    { stage: "luna_analysis", state: "skipped", causeCode: UNREACHED },
    { stage: "persistence", state: "complete" },
  ];
  const runComposition = composePublicAuditRunV2({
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
      rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable",
    },
    sources: [],
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: UNREACHED }],
      essentialObservationStatus: "incomplete",
    },
  });
  // Findings are derived only from the measured facts of the run itself; never from the capture input.
  const measuredRun = runComposition.run as PublicAuditRunV2;
  const tlsFinding = evaluatePublicAuditTlsCertificateFindingV1(measuredRun, input.createId());
  const headerFindings = evaluatePublicAuditSecurityHeaderFindingsV1(measuredRun, input.createId);
  const serverErrorFinding = evaluatePublicAuditHttpServerErrorFindingV1(measuredRun, input.createId());
  const dnsFinding = evaluatePublicAuditDnsNonPublicFindingV1(measuredRun, input.createId());
  const findings = [...(dnsFinding ? [dnsFinding] : []), ...(tlsFinding ? [tlsFinding] : []), ...(serverErrorFinding ? [serverErrorFinding] : []), ...headerFindings];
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
  ];
  const { run, report } = composePublicAuditReportV2({
    runComposition,
    reportId: input.reportId,
    findings,
    modelAdvisories: [],
    factGroups,
    sources: [],
    legalConsequences: [],
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] },
    limitations: [],
    summaryCode: findings.length > 0 ? "accredited_findings" : "audit_incomplete",
  }, createPublicAuditCausalValidationV1());
  return { run, captureFacts: runComposition.captureFacts, report };
}
