import { createPublicAuditCausalValidationV1 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import { createPublicAuditProcessorCompositionV2 } from "./public-audit-processor-composition-v2.js";
import type { PublicAuditRunLunaAnalysisResultV2 } from "./public-audit-run-luna-analysis-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";

const claim = {
  jobId: "123e4567-e89b-42d3-a456-426614174030", analysisId: "123e4567-e89b-42d3-a456-426614174030",
  hostname: "example.org", profileVersion: "public-audit-v1", targetUrl: "https://example.org/start",
  leaseToken: "123e4567-e89b-42d3-a456-426614174031",
} as const;
const ids = {
  analysisId: claim.analysisId, runId: "123e4567-e89b-42d3-a456-426614174032",
  requestId: "123e4567-e89b-42d3-a456-426614174033", reportId: "123e4567-e89b-42d3-a456-426614174034",
  findingId: "123e4567-e89b-42d3-a456-426614174035",
};
const requestedUrl404Context = {
  requestId: ids.requestId, targetUrl: claim.targetUrl,
  openedTargetUrls: { reject: claim.targetUrl, accept_withdraw: claim.targetUrl },
};
const startedAt = "2026-12-13T10:00:00.000Z";
const completedAt = "2026-12-13T10:01:00.000Z";

describe("public audit processor pure composition V2", () => {
  it("runs real Run, assessment and Report composers with correlated IDs, context and shared validator", async () => {
    const bundle = makeBundle();
    let navigationId = 40;
    const validator = createPublicAuditCausalValidationV1();
    let ruleCatalogReads = 0;
    const sharedValidator = {
      get causalRuleRefs() { ruleCatalogReads += 1; return validator.causalRuleRefs; },
      validateCausalGroup: validator.validateCausalGroup,
    };
    const dependencies = createPublicAuditProcessorCompositionV2({
      ...injectedPorts(),
      causalValidation: sharedValidator,
      runInput: { execute: async ({ claim: actualClaim, ids: actualIds, bundle: actualBundle }) => ({
        bundle: actualBundle,
        navigationEvents: projectPublicAuditNavigationFactsToEventsV1({
          facts: actualBundle.navigationFacts, startedAt, completedAt,
          createId: () => `123e4567-e89b-42d3-a456-${String(navigationId++).padStart(12, "0")}`,
        }),
        runId: actualIds.runId, hostname: actualClaim.hostname, startedAt, completedAt,
        status: "incomplete", profileVersion: actualClaim.profileVersion,
        deterministicRulesVersion: "public-deterministic-rules-v1", lunaModelVersion: "gpt-6-luna",
        stages: [
          { stage: "target_resolution", state: "complete" },
          { stage: "navigation", state: "incomplete", causeCode: "baseline_response_missing" },
          { stage: "capture", state: "incomplete", causeCode: "capture_observation_incomplete" },
          { stage: "consent", state: "incomplete", causeCode: "capture_observation_incomplete" },
          { stage: "deterministic_checks", state: "incomplete", causeCode: "capture_observation_incomplete" },
          { stage: "luna_analysis", state: "skipped", causeCode: "capture_observation_incomplete" },
          { stage: "persistence", state: "skipped", causeCode: "capture_observation_incomplete" },
        ],
        consentStates: { before_consent: "unavailable", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable" },
        sources: [], observations: [],
        coverage: { observedControlIds: [], unobserved: [], essentialObservationStatus: "incomplete" },
      }) },
    });
    const runComposition = await dependencies.runComposer.execute({
      claim, ids, bundle, startedAt, signal: new AbortController().signal, deadlineAt: 123,
    });
    const luna = {
      status: "completed", manifest: {},
      investigation: { action: "no_request", initialAdvisory: null, finalAdvisory: null,
        followupStatus: "not_requested", requestPending: false },
      modelAdvisories: [],
    } as unknown as PublicAuditRunLunaAnalysisResultV2;
    const admission = { requestedUrl404Context };
    const assessment = await dependencies.assessment.execute({
      claim, ids, runComposition, luna, admission, signal: new AbortController().signal, reserveBytes: () => {},
    });
    const composed = dependencies.reportComposer.compose({
      runComposition, reportId: ids.reportId, ...assessment.reportInput, modelAdvisories: luna.modelAdvisories,
    }, requestedUrl404Context);

    expect(runComposition.run.runId).toBe(ids.runId);
    expect(composed.report).toMatchObject({
      reportId: ids.reportId, runId: ids.runId, status: "incomplete", score: { state: "not_evaluable", value: null },
      findings: [], modelAdvisories: luna.modelAdvisories,
    });
    expect(composed.report.reportId).not.toBe(composed.report.runId);
    expect(assessment.reportInput.summaryCode).toBe("audit_incomplete");
    expect(ruleCatalogReads).toBeGreaterThanOrEqual(2);
    expect(composed.report).not.toHaveProperty("requestedUrl404Context");
  });
});

function injectedPorts(): Omit<Parameters<typeof createPublicAuditProcessorCompositionV2>[0], "causalValidation" | "runInput"> {
  const unused = async () => { throw new Error("not_used_by_composition_spec"); };
  return {
    createId: () => ids.runId, now: () => 1, nowDate: () => new Date(startedAt), timeoutMs: 1000, cleanupGraceMs: 100,
    budget: { reserve: () => {} },
    admission: { execute: unused }, capture: { execute: unused }, luna: { execute: unused },
    finalRunComposer: { execute: unused }, cleanup: { execute: unused },
  } as never;
}

function makeBundle() {
  const attributions = [
    ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ] as const;
  const cause = "capture_observation_incomplete" as const;
  const phase = (name: string, checkpoints: readonly string[]) => ({
    phase: name,
    checkpoints: checkpoints.map((checkpoint) => ({ checkpoint, status: "incomplete", observedAt: null, causeCode: cause,
      sourceCauses: { network: cause, dns: cause, tls: cause, headers: cause } })),
    sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
    causes: { network: cause, dns: cause, tls: cause, headers: cause }, events: [], dnsResolutions: [], tlsConnections: [],
  });
  return createPublicAuditCaptureBundleV2({
    contractVersion: 2, analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId,
    requestedHostname: claim.hostname,
    deterministicFacts: { contractVersion: 2, analysisId: claim.analysisId, runId: ids.runId,
      requestId: ids.requestId, requestedHostname: claim.hostname, captureComplete: false, captureCauseCode: cause,
      branches: [
        { branch: "reject", phases: [phase("before_consent", ["initial"]), phase("rejected", ["after_action"])] },
        { branch: "accept_withdraw", phases: [phase("before_consent", ["initial"]),
          phase("accepted", ["after_action", "after_reload"]), phase("after_withdrawal", ["after_action", "after_reload"])] },
      ] },
    navigationFacts: { contractVersion: 2, analysisId: claim.analysisId, runId: ids.runId, requestId: ids.requestId,
      requestedHostname: claim.hostname,
      coverage: attributions.map(([branch, phaseName, checkpoint]) => ({ branch, phase: phaseName,
        checkpoint, status: "incomplete", causeCode: cause })), events: [] },
  });
}
