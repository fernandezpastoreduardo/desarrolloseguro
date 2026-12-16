import {
  calculatePublicAuditRubricV2,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditRunV2,
} from "@desarrolloseguro/core";
import { publicAuditReportFixture } from "./public-audit-v1-fixture.js";

const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174223";

export function publicAuditV2PersistenceFixture(input: {
  reportId?: string;
  runId?: string;
  requestId?: string;
  analysisId?: string;
  hostname?: string;
} = {}): { run: unknown; captureFacts: unknown; report: Record<string, unknown> } {
  const reportId = input.reportId ?? "123e4567-e89b-42d3-a456-426614174200";
  const runId = input.runId ?? RUN_ID;
  const requestId = input.requestId ?? "123e4567-e89b-42d3-a456-426614174222";
  const analysisId = input.analysisId ?? "123e4567-e89b-42d3-a456-426614174221";
  const hostname = input.hostname ?? "audit.example.org";
  const captureFacts = parsePublicAuditCaptureDeterministicFactsV2({
    contractVersion: 2,
    analysisId,
    runId,
    requestId,
    requestedHostname: hostname,
    captureComplete: true,
    captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [
        phase("before_consent", [START]),
        phase("rejected", ["2026-12-11T10:00:01.000Z"]),
      ] },
      { branch: "accept_withdraw", phases: [
        phase("before_consent", ["2026-12-11T10:00:02.000Z"]),
        phase("accepted", ["2026-12-11T10:00:03.000Z", "2026-12-11T10:00:04.000Z"]),
        phase("after_withdrawal", ["2026-12-11T10:00:05.000Z", "2026-12-11T10:00:06.000Z"]),
      ] },
    ],
  });
  const navigationEvents = {
    navigationEventsVersion: "public-audit-navigation-events-v1" as const,
    requestedNavigations: ["reject", "accept_withdraw"].map((branch, index) => ({
      navigationId: index === 0 ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      branch,
      phase: "before_consent" as const,
      checkpoint: "initial" as const,
      requestedDocumentHostname: hostname,
      requestedDocumentStatusCode: 200,
      requestedDocumentObservedAt: index === 0 ? START : "2026-12-11T10:00:02.000Z",
      requestedDocumentScheme: "https" as const,
      finalHostname: hostname,
      finalScheme: "https" as const,
    })),
    redirectChain: [],
    documentNavigations: [],
  };
  const deterministicMeasurements = {
    policyVersion: "public-audit-deterministic-measurements-v1" as const,
    requestId,
    observations: [],
    evidence: [],
  };
  const reportV1 = publicAuditReportFixture({ reportId, hostname, completedAt: END });
  const run = parsePublicAuditRunV2({
    policyVersion: "public-audit-run-v2",
    runId,
    hostname,
    finalHostname: hostname,
    finalScheme: "https",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-audit-rules-v1",
    lunaModelVersion: "gpt-6-luna",
    startedAt: START,
    completedAt: END,
    status: "complete",
    redirectChain: [],
    navigationEventsVersion: navigationEvents.navigationEventsVersion,
    navigationEvents,
    deterministicMeasurements,
    stages: [
      { stage: "target_resolution", state: "complete" },
      { stage: "navigation", state: "complete" },
      { stage: "capture", state: "complete" },
      { stage: "consent", state: "complete" },
      { stage: "deterministic_checks", state: "complete" },
      { stage: "luna_analysis", state: "complete" },
      { stage: "persistence", state: "complete" },
    ],
    consentStates: {
      before_consent: "observed",
      rejected: "observed",
      accepted: "observed",
      withdrawn: "observed",
    },
    sources: [],
    observations: [],
    coverage: { observedControlIds: [], unobserved: [], essentialObservationStatus: "complete" },
  }, { facts: captureFacts });
  const rubric = calculatePublicAuditRubricV2({
    essentialObservationStatus: "complete",
    findings: [],
    factGroups: [],
    evidenceRefs: [],
    sourceRefs: [],
  });
  const report = {
    ...reportV1,
    policyVersion: "public-audit-published-report-v2",
    reportId,
    runId,
    hostname,
    startedAt: START,
    completedAt: END,
    finalHostname: hostname,
    finalScheme: "https",
    causalGroupingVersion: "public-audit-fact-grouping-v1",
    factGroups: [],
    modelAdvisories: [],
    rubricVersion: rubric.rubricVersion,
    rubric,
    score: {
      policyVersion: "public-audit-score-v2",
      rubricVersion: rubric.rubricVersion,
      state: "scored",
      value: 100,
      reasonCodes: [],
      severityCaps: [],
    },
    navigationEventsVersion: navigationEvents.navigationEventsVersion,
    navigationEvents,
    deterministicMeasurements,
  };
  return { run, captureFacts, report };
}

function phase(
  name: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
  observedAt: string[],
) {
  const checkpointNames = name === "before_consent" ? ["initial"]
    : name === "rejected" ? ["after_action"]
      : ["after_action", "after_reload"];
  return {
    phase: name,
    checkpoints: checkpointNames.map((checkpoint, index) => ({
      checkpoint,
      status: "complete" as const,
      observedAt: observedAt[index],
      causeCode: null,
      sourceCauses: { network: null, dns: null, tls: null, headers: null },
    })),
    sources: { network: "complete" as const, dns: "complete" as const, tls: "complete" as const, headers: "complete" as const },
    causes: { network: null, dns: null, tls: null, headers: null },
    events: [],
    dnsResolutions: [],
    tlsConnections: [],
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}
