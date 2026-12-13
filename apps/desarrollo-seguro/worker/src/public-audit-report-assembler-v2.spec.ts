import { describe, expect, it } from "vitest";
import { createPublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import { assemblePublicAuditReportV2, type PublicAuditReportAssemblerV2Input } from "./public-audit-report-assembler-v2.js";
import { assemblePublicAuditRunV2 } from "./public-audit-run-assembler-v2.js";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import { projectPublicAuditDeterministicMeasurementsV2 } from "./public-audit-deterministic-measurements-projector-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import { composePublicAuditReportV2 } from "./public-audit-report-composer-v2.js";
import type { PublicAuditRunComposerV2Result } from "./public-audit-run-composer-v2.js";

const REPORT_ID = "123e4567-e89b-42d3-a456-426614174040";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174031";
const EVIDENCE_ID = "123e4567-e89b-42d3-a456-426614174041";
const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";

describe("public audit ReportV2 assembler", () => {
  it("composes ReportV2 from the same incomplete Run, evidence, and FactsV2", () => {
    const input = incompleteInput();
    const runComposition = {
      run: input.run,
      captureFacts: input.facts as PublicAuditRunComposerV2Result["captureFacts"],
      evidence: input.evidence,
      recipientObservationStatus: "unknown" as const,
      dataFlows: [] as [],
    };
    const reportInput = {
      runComposition,
      reportId: input.reportId,
      findings: input.findings,
      modelAdvisories: input.modelAdvisories,
      factGroups: input.factGroups,
      sources: input.sources,
      legalConsequences: input.legalConsequences,
      diagnostics: input.diagnostics,
      limitations: input.limitations,
      summaryCode: input.summaryCode,
    };
    const composed = composePublicAuditReportV2(reportInput, createPublicAuditCausalValidationV1());

    expect(composed.run).toBe(input.run);
    expect(composed.report).toEqual(assemblePublicAuditReportV2(input, createPublicAuditCausalValidationV1()));
    expect(composed.report).toMatchObject({
      status: "incomplete", score: { state: "not_evaluable", value: null },
      recipientObservationStatus: "unknown", findings: [], evidence: [], dataFlows: [],
    });
    expect(() => composePublicAuditReportV2({
      ...reportInput,
      runComposition: { ...runComposition, recipientObservationStatus: "none_observed" },
    } as never, createPublicAuditCausalValidationV1())).toThrow("public_audit_report_composer_v2_invalid");
  });

  it("assembles a scored complete report from correlated V2 facts and Run", () => {
    const input = completeInput();
    input.modelAdvisories = [{
      advisoryRef: "123e4567-e89b-42d3-a456-426614174042",
      category: "technical_behavior",
      summaryCode: "technical_result_requires_review",
      evidenceRefs: [EVIDENCE_ID],
      sourceRefs: [],
    }];
    const report = assemblePublicAuditReportV2(input, createPublicAuditCausalValidationV1());

    expect(report).toMatchObject({
      reportId: REPORT_ID,
      runId: RUN_ID,
      status: "complete",
      summaryCode: "audit_complete",
      score: { state: "scored", value: 100 },
      findings: [], modelAdvisories: [expect.objectContaining({ advisoryRef: "123e4567-e89b-42d3-a456-426614174042" })],
      coverage: { essentialObservationStatus: "complete", unobserved: [] },
    });
  });

  it("returns a no-score incomplete report without manufacturing findings or evidence", () => {
    const input = incompleteInput();
    const report = assemblePublicAuditReportV2(input, createPublicAuditCausalValidationV1());

    expect(report).toMatchObject({
      reportId: REPORT_ID,
      runId: RUN_ID,
      status: "incomplete",
      summaryCode: "audit_incomplete",
      score: { state: "not_evaluable", value: null },
      findings: [], modelAdvisories: [], evidence: [], dataFlows: [],
    });
    expect(JSON.stringify(report)).not.toContain("deterministicFacts");
  });

  it("rejects same report/run id, malformed identity, extra fields, and causal groups without admission context", () => {
    const input = incompleteInput();
    expect(() => assemblePublicAuditReportV2({ ...input, reportId: RUN_ID }, createPublicAuditCausalValidationV1()))
      .toThrow("public_audit_report_assembler_v2_invalid");
    expect(() => assemblePublicAuditReportV2({ ...input, reportId: "bad" }, createPublicAuditCausalValidationV1()))
      .toThrow("public_audit_report_assembler_v2_invalid");
    expect(() => assemblePublicAuditReportV2({ ...input, surprise: true } as PublicAuditReportAssemblerV2Input,
      createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
    expect(() => assemblePublicAuditReportV2({ ...input, factGroups: [{
      factGroupRef: "requested-url-404", causalRuleRef: "requested_url_unavailable_404_v1",
      findingIds: [], evidenceRefs: [],
    }] }, createPublicAuditCausalValidationV1())).toThrow("public_audit_report_assembler_v2_invalid");
  });

  it("rejects deterministic facts from a different run", () => {
    const input = incompleteInput();
    const facts = structuredClone(input.facts) as Record<string, unknown>;
    facts.runId = "123e4567-e89b-42d3-a456-426614174099";
    expect(() => assemblePublicAuditReportV2({ ...input, facts }, createPublicAuditCausalValidationV1()))
      .toThrow("public_audit_report_assembler_v2_invalid");
  });
});

function completeInput(): PublicAuditReportAssemblerV2Input {
  const identity = {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: RUN_ID,
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org",
  };
  const checkpoint = (name: string) => ({
    checkpoint: name, status: "complete", observedAt: START, causeCode: null,
    sourceCauses: { network: null, dns: null, tls: null, headers: null },
  });
  const phase = (name: string, checkpointNames: string[], branch: "reject" | "accept_withdraw") => {
    const isBaseline = name === "before_consent";
    return {
      phase: name,
      checkpoints: checkpointNames.map(checkpoint),
      sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
      causes: { network: null, dns: null, tls: null, headers: null },
      events: isBaseline ? [{
        branch, sequence: 1, documentSequence: 1, connectionSequence: 1,
        phaseAtStart: "before_consent", checkpoint: "initial", responsePhase: "before_consent",
        hostname: "example.org", scheme: "https", method: "GET", resourceType: "document", isMainDocument: true,
        outcome: "completed", statusCode: 200, redirect: null,
        securityHeaders: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true },
        observedAt: START,
      }] : [],
      dnsResolutions: isBaseline ? [{ branch, sequence: 1, checkpoint: "initial", hostname: "example.org",
        status: "resolved", aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public",
        authorization: "authorized", observedAt: START }] : [],
      tlsConnections: isBaseline ? [{ branch, connectionSequence: 1, hostname: "example.org",
        observedPhase: "before_consent", checkpoint: "initial", protocol: "TLSv1.3",
        certificate: "valid", hostnameMatch: "match", observedAt: START }] : [],
    };
  };
  const deterministicFacts = {
    contractVersion: 2, ...identity, captureComplete: true, captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [phase("before_consent", ["initial"], "reject"), phase("rejected", ["after_action"], "reject")] },
      { branch: "accept_withdraw", phases: [phase("before_consent", ["initial"], "accept_withdraw"),
        phase("accepted", ["after_action", "after_reload"], "accept_withdraw"),
        phase("after_withdrawal", ["after_action", "after_reload"], "accept_withdraw")] },
    ],
  };
  const attributions = [
    ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ];
  const navigationEvents = {
    contractVersion: 2, ...identity,
    coverage: attributions.map(([branch, phaseName, checkpointName]) => ({
      branch, phase: phaseName, checkpoint: checkpointName, status: "complete", causeCode: null,
    })),
    events: attributions.map(([branch, phaseName, checkpointName]) => ({
      branch, phase: phaseName, checkpoint: checkpointName, sequence: 1, kind: "requested_document",
      observedAt: START, responseObservedAt: START, destinationStatusCode: null, destinationObservedAt: null,
      fromHostname: "example.org", fromScheme: "https", toHostname: null, toScheme: null,
      statusCode: 200, initiatorType: null, sourceSequence: null, destinationSequence: null,
    })),
  };
  const bundle = createPublicAuditCaptureBundleV2({
    contractVersion: 2, ...identity, deterministicFacts,
    navigationFacts: navigationEvents,
  });
  let navigationIdIndex = 0;
  const projectedNavigationEvents = projectPublicAuditNavigationFactsToEventsV1({
    facts: bundle.navigationFacts, startedAt: START, completedAt: END,
    createId: () => `123e4567-e89b-42d3-a456-${String(426614174100 + navigationIdIndex++).padStart(12, "0")}`,
  });
  const deterministicMeasurements = projectPublicAuditDeterministicMeasurementsV2({
    startedAt: START, completedAt: END, facts: bundle.deterministicFacts,
    navigationEvents: projectedNavigationEvents,
  });
  const run = assemblePublicAuditRunV2({
    bundle, navigationEvents: projectedNavigationEvents, deterministicMeasurements, runId: RUN_ID,
    hostname: "example.org", startedAt: START, completedAt: END, status: "complete",
    profileVersion: "public-audit-v1", deterministicRulesVersion: "public-deterministic-rules-v1",
    lunaModelVersion: "gpt-6-luna", stages: [
      { stage: "target_resolution", state: "complete" }, { stage: "navigation", state: "complete" },
      { stage: "capture", state: "complete" }, { stage: "consent", state: "complete" },
      { stage: "deterministic_checks", state: "complete" }, { stage: "luna_analysis", state: "complete" },
      { stage: "persistence", state: "complete" },
    ],
    consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "observed" },
    sources: [], observations: [{ controlId: "DS-HTTP-01", phase: "before_consent", observedAt: START,
      outcome: "pass", severity: "none", certainty: "confirmed", summaryCode: "http_response_observed",
      evidenceRefs: [EVIDENCE_ID], sourceRefs: [] }],
    coverage: { observedControlIds: ["DS-HTTP-01"], essentialObservationStatus: "complete", unobserved: [] },
  });
  return {
    reportId: REPORT_ID, run, facts: bundle.deterministicFacts, findings: [], modelAdvisories: [], factGroups: [], sources: [],
    evidence: [{ evidenceRef: EVIDENCE_ID, type: "network", phase: "before_consent", observedAt: START,
      hostname: "example.org", resourceType: "document", scheme: "https", method: "GET", outcome: "completed",
      statusCode: 200, dataCategory: "network_metadata" }],
    recipientObservationStatus: "none_observed", dataFlows: [], legalConsequences: [], summaryCode: "audit_complete",
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [], limitations: [] }, limitations: [],
  };
}

function incompleteInput(): PublicAuditReportAssemblerV2Input {
  const identity = {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: RUN_ID,
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org",
  };
  const phases = (branch: "reject" | "accept_withdraw") => {
    const definitions = branch === "reject"
      ? [["before_consent", ["initial"]], ["rejected", ["after_action"]]]
      : [["before_consent", ["initial"]], ["accepted", ["after_action", "after_reload"]],
        ["after_withdrawal", ["after_action", "after_reload"]]];
    return definitions.map(([phase, checkpoints]) => ({
      phase,
      checkpoints: (checkpoints as string[]).map((checkpoint) => ({
        checkpoint, status: "incomplete", observedAt: null, causeCode: "capture_timeout",
        sourceCauses: { network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
          tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable" },
      })),
      sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
      causes: { network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
        tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable" },
      events: [], dnsResolutions: [], tlsConnections: [],
    }));
  };
  const attributions = [
    ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ];
  const facts = {
    contractVersion: 2, ...identity, captureComplete: false, captureCauseCode: "capture_timeout",
    branches: [{ branch: "reject", phases: phases("reject") },
      { branch: "accept_withdraw", phases: phases("accept_withdraw") }],
  };
  const bundle = createPublicAuditCaptureBundleV2({
    contractVersion: 2, ...identity, deterministicFacts: facts,
    navigationFacts: { contractVersion: 2, ...identity,
      coverage: attributions.map(([branch, phase, checkpoint]) => ({
        branch, phase, checkpoint, status: "incomplete", causeCode: "capture_observation_incomplete",
      })), events: [] },
  });
  const navigationEvents = {
    navigationEventsVersion: "public-audit-navigation-events-v1" as const,
    requestedNavigations: (["reject", "accept_withdraw"] as const).map((branch, index) => ({
      navigationId: index ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      branch, phase: "before_consent" as const, checkpoint: "initial" as const,
      requestedDocumentHostname: "example.org", requestedDocumentStatusCode: null,
      requestedDocumentObservedAt: null, requestedDocumentScheme: "https" as const,
      finalHostname: null, finalScheme: null,
    })), redirectChain: [], documentNavigations: [],
  };
  const deterministicMeasurements = projectPublicAuditDeterministicMeasurementsV2({
    startedAt: START, completedAt: END, facts: bundle.deterministicFacts, navigationEvents,
  });
  const run = assemblePublicAuditRunV2({
    bundle, navigationEvents, deterministicMeasurements, runId: RUN_ID, hostname: "example.org",
    startedAt: START, completedAt: END, status: "incomplete", profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-deterministic-rules-v1", lunaModelVersion: null,
    stages: [
      { stage: "target_resolution", state: "complete" },
      { stage: "navigation", state: "incomplete", causeCode: "baseline_response_missing" },
      { stage: "capture", state: "incomplete", causeCode: "capture_timeout" },
      { stage: "consent", state: "incomplete", causeCode: "capture_timeout" },
      { stage: "deterministic_checks", state: "incomplete", causeCode: "capture_timeout" },
      { stage: "luna_analysis", state: "skipped", causeCode: "capture_timeout" },
      { stage: "persistence", state: "skipped", causeCode: "capture_timeout" },
    ],
    consentStates: { before_consent: "unavailable", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable" },
    sources: [], observations: [], coverage: { observedControlIds: [], essentialObservationStatus: "incomplete",
      unobserved: [{ controlId: "DS-NAV-01", stage: "navigation", causeCode: "baseline_response_missing" }] },
  });
  return {
    reportId: REPORT_ID, run, facts: bundle.deterministicFacts, findings: [], modelAdvisories: [], factGroups: [], sources: [], evidence: [],
    recipientObservationStatus: "unknown", dataFlows: [], legalConsequences: [], summaryCode: "audit_incomplete",
    diagnostics: { policyVersion: "public-audit-diagnostics-v1", diagnostics: [
      { stage: "navigation", code: "http_request_failed", effect: "coverage_gap", controlId: "DS-NAV-01" },
      { stage: "capture", code: "browser_runtime_unavailable", effect: "stage_failed" },
      { stage: "consent", code: "consent_control_unavailable", effect: "stage_failed" },
      { stage: "deterministic_checks", code: "http_request_failed", effect: "stage_failed" },
      { stage: "luna_analysis", code: "model_unavailable", effect: "stage_failed" },
    ], limitations: [] },
    limitations: [],
  };
}
