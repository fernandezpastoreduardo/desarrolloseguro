import { describe, expect, it } from "vitest";
import { parsePublicAuditRunV1 } from "./public-audit-contract-v1.js";
import { parsePublicAuditRunV2, type PublicAuditRunV2 } from "./public-audit-run-v2.js";
import type { PublicAuditCaptureDeterministicFactsV2 } from "./public-audit-capture-deterministic-facts-v2.js";

const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";
const RUN_ID = "123e4567-e89b-42d3-a456-426614174220";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174222";
const BASELINE_IDS = {
  reject: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  accept_withdraw: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};

describe("public audit run v2", () => {
  it("parses a v2 run with two independent, agreeing baselines", () => {
    const { run, context } = validRun();
    expect(parsePublicAuditRunV2(run, context)).toEqual(run);
  });

  it("requires the common baseline destination to match both complete observations", () => {
    const { run, context } = validRun();
    const wrongDestination = structuredClone(run);
    wrongDestination.finalHostname = "other.example.org";
    expect(() => parsePublicAuditRunV2(wrongDestination, context)).toThrow("public_audit_run_v2_invalid");

    const missingDestination = structuredClone(run);
    missingDestination.finalScheme = null;
    expect(() => parsePublicAuditRunV2(missingDestination, context)).toThrow("public_audit_run_v2_invalid");
  });

  it("keeps divergent baseline destinations local and marks the run incomplete", () => {
    const { run, context } = validRun();
    const divergent = structuredClone(run);
    divergent.status = "incomplete";
    divergent.finalHostname = null;
    divergent.finalScheme = null;
    divergent.navigationEvents.requestedNavigations[1]!.finalHostname = "landing.example.org";
    divergent.navigationEvents.redirectChain.push({
      navigationId: BASELINE_IDS.accept_withdraw,
      branch: "accept_withdraw",
      phase: "before_consent",
      checkpoint: "initial",
      sequence: 1,
      observedAt: "2026-12-11T10:00:03.000Z",
      fromHostname: "example.org",
      fromScheme: "https",
      toHostname: "landing.example.org",
      toScheme: "https",
      statusCode: 302,
      destinationStatusCode: 200,
      destinationObservedAt: "2026-12-11T10:00:04.000Z",
    });
    divergent.redirectChain = [];
    divergent.stages = divergent.stages.map((stage) => stage.stage === "navigation"
      ? { stage: stage.stage, state: "incomplete", causeCode: "baseline_destination_diverged" }
      : stage);
    divergent.coverage.essentialObservationStatus = "incomplete";
    divergent.coverage.unobserved = [{
      controlId: "DS-HTTP-01", stage: "navigation", causeCode: "baseline_destination_diverged",
    }];

    const parsed = parsePublicAuditRunV2(divergent, context);
    expect(parsed.finalHostname).toBeNull();
    expect(parsed.finalScheme).toBeNull();
    expect(parsed.navigationEvents.requestedNavigations.map(({ finalHostname }) => finalHostname))
      .toEqual(["example.org", "landing.example.org"]);
    expect(parsed.status).toBe("incomplete");
    expect(parsed.coverage.essentialObservationStatus).toBe("incomplete");
  });

  it("copies only an identical HTTP baseline chain and canonicalizes its DTO field order", () => {
    const { run, context } = validRun();
    const withSharedRedirect = structuredClone(run);
    withSharedRedirect.finalHostname = "www.example.org";
    withSharedRedirect.redirectChain = [{
      statusCode: 302,
      fromHostname: "example.org",
      toHostname: "www.example.org",
    }];
    withSharedRedirect.navigationEvents.requestedNavigations[0]!.finalHostname = "www.example.org";
    withSharedRedirect.navigationEvents.requestedNavigations[1]!.requestedDocumentObservedAt =
      "2026-12-11T10:00:02.000Z";
    withSharedRedirect.navigationEvents.requestedNavigations[1]!.finalHostname = "www.example.org";
    for (const [index, navigationId] of Object.values(BASELINE_IDS).entries()) {
      const observedAt = index === 0 ? "2026-12-11T10:00:01.000Z" : "2026-12-11T10:00:03.000Z";
      withSharedRedirect.navigationEvents.redirectChain.push({
        navigationId,
        branch: index === 0 ? "reject" : "accept_withdraw",
        phase: "before_consent",
        checkpoint: "initial",
        sequence: 1,
        observedAt,
        fromHostname: "example.org",
        fromScheme: "https",
        toHostname: "www.example.org",
        toScheme: "https",
        statusCode: 302,
        destinationStatusCode: 200,
        destinationObservedAt: index === 0 ? "2026-12-11T10:00:01.500Z" : "2026-12-11T10:00:03.500Z",
      });
    }

    const parsed = parsePublicAuditRunV2(withSharedRedirect, context);
    expect(parsed.finalHostname).toBe("www.example.org");
    expect(parsed.redirectChain).toEqual([{
      fromHostname: "example.org",
      toHostname: "www.example.org",
      statusCode: 302,
    }]);
  });

  it("does not invent a common destination when one baseline has no response", () => {
    const { run, context } = validRun();
    const incompleteBaseline = structuredClone(run);
    incompleteBaseline.status = "incomplete";
    incompleteBaseline.finalHostname = null;
    incompleteBaseline.finalScheme = null;
    incompleteBaseline.navigationEvents.requestedNavigations[1]!.requestedDocumentStatusCode = null;
    incompleteBaseline.navigationEvents.requestedNavigations[1]!.requestedDocumentObservedAt = null;
    incompleteBaseline.navigationEvents.requestedNavigations[1]!.finalHostname = null;
    incompleteBaseline.navigationEvents.requestedNavigations[1]!.finalScheme = null;
    incompleteBaseline.stages = incompleteBaseline.stages.map((stage) => stage.stage === "navigation"
      ? { stage: stage.stage, state: "incomplete", causeCode: "baseline_response_missing" }
      : stage);
    incompleteBaseline.coverage.essentialObservationStatus = "incomplete";
    incompleteBaseline.coverage.unobserved = [{
      controlId: "DS-HTTP-01", stage: "navigation", causeCode: "baseline_response_missing",
    }];

    expect(parsePublicAuditRunV2(incompleteBaseline, context).finalHostname).toBeNull();
  });

  it("rejects v1 payloads, wrong product profiles, unknown fields, and capture correlation", () => {
    const { run, context } = validRun();
    expect(() => parsePublicAuditRunV2({ ...run, policyVersion: "public-audit-run-v1" }, context)).toThrow();
    expect(() => parsePublicAuditRunV2({ ...run, profileVersion: "another-profile" }, context)).toThrow();
    expect(() => parsePublicAuditRunV2({ ...run, rawCapture: "Set-Cookie: session=secret" }, context)).toThrow();

    const wrongRunId = { ...context, facts: { ...context.facts, runId: "123e4567-e89b-42d3-a456-426614174999" } };
    expect(() => parsePublicAuditRunV2(run, wrongRunId)).toThrow();
  });

  it("keeps the v1 parser strict and unchanged for v2 payloads", () => {
    const { run } = validRun();
    expect(() => parsePublicAuditRunV1(run)).toThrow("public_audit_run_invalid");
  });
});

function validRun(): {
  run: PublicAuditRunV2;
  context: { facts: PublicAuditCaptureDeterministicFactsV2 };
} {
  const facts = makeFacts();
  const navigationEvents = {
    navigationEventsVersion: "public-audit-navigation-events-v1" as const,
    requestedNavigations: (["reject", "accept_withdraw"] as const).map((branch) => ({
      navigationId: BASELINE_IDS[branch],
      branch,
      phase: "before_consent" as const,
      checkpoint: "initial" as const,
      requestedDocumentHostname: "example.org",
      requestedDocumentStatusCode: 200,
      requestedDocumentObservedAt: START,
      requestedDocumentScheme: "https" as const,
      finalHostname: "example.org",
      finalScheme: "https" as const,
    })),
    redirectChain: [],
    documentNavigations: [],
  };

  return {
    context: { facts },
    run: {
      policyVersion: "public-audit-run-v2",
      runId: RUN_ID,
      hostname: "example.org",
      finalHostname: "example.org",
      finalScheme: "https",
      profileVersion: "public-audit-v1",
      deterministicRulesVersion: "public-deterministic-rules-v1",
      lunaModelVersion: "gpt-6-luna",
      startedAt: START,
      completedAt: END,
      status: "complete",
      redirectChain: [],
      navigationEventsVersion: "public-audit-navigation-events-v1",
      navigationEvents,
      deterministicMeasurements: {
        policyVersion: "public-audit-deterministic-measurements-v1",
        requestId: REQUEST_ID,
        observations: [],
        evidence: [],
      },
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
      sources: [{ sourceRef: "source-1", version: "2026-12" }],
      observations: [],
      coverage: {
        observedControlIds: [],
        unobserved: [],
        essentialObservationStatus: "complete",
      },
    },
  };
}

function makeFacts(): PublicAuditCaptureDeterministicFactsV2 {
  const phase = (
    name: "before_consent" | "rejected" | "accepted" | "after_withdrawal",
    ...observedAt: string[]
  ) => {
    const checkpointNames = name === "before_consent" ? ["initial"]
      : name === "rejected" ? ["after_action"]
        : ["after_action", "after_reload"];
    return {
      phase: name,
      checkpoints: checkpointNames.map((checkpoint, index) => ({
        checkpoint,
        status: "complete" as const,
        observedAt: observedAt[index]!,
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
  };
  return {
    contractVersion: 2,
    analysisId: "123e4567-e89b-42d3-a456-426614174221",
    runId: RUN_ID,
    requestId: REQUEST_ID,
    requestedHostname: "example.org",
    captureComplete: true,
    captureCauseCode: null,
    branches: [
      { branch: "reject", phases: [
        phase("before_consent", START),
        phase("rejected", "2026-12-11T10:00:01.000Z"),
      ] },
      { branch: "accept_withdraw", phases: [
        phase("before_consent", "2026-12-11T10:00:02.000Z"),
        phase("accepted", "2026-12-11T10:00:03.000Z", "2026-12-11T10:00:04.000Z"),
        phase("after_withdrawal", "2026-12-11T10:00:05.000Z", "2026-12-11T10:00:06.000Z"),
      ] },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
}
