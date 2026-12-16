import { describe, expect, it } from "vitest";
import type { PublicAuditRunV2 } from "@desarrolloseguro/core";
import { createPublicAuditCaptureBundleV2 } from "./public-audit-capture-bundle-v2.js";
import {
  assemblePublicAuditRunV2,
  type PublicAuditRunAssemblerV2Input,
} from "./public-audit-run-assembler-v2.js";
import { projectPublicAuditNavigationFactsToEventsV1 } from "./public-audit-navigation-facts-projector-v2.js";
import { projectPublicAuditRunEvidenceV2 } from "./public-audit-run-evidence-projection-v2.js";
import { composePublicAuditRunV2, type PublicAuditRunComposerV2Input } from "./public-audit-run-composer-v2.js";

const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";
const IDENTITY = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};

describe("public audit RunV2 assembler", () => {
  it("composes the capture bundle through public evidence into the same validated incomplete RunV2", () => {
    const { input } = fixture();
    const composerInput = withoutMeasurements(input);

    const composed = composePublicAuditRunV2(composerInput);

    expect(composed.run).toEqual(assemblePublicAuditRunV2(input));
    expect(composed.run).toMatchObject({ status: "incomplete", finalHostname: null, finalScheme: null });
    expect(composed).toMatchObject({
      captureFacts: { contractVersion: 2, runId: IDENTITY.runId, requestId: IDENTITY.requestId },
      evidence: [], recipientObservationStatus: "unknown", dataFlows: [],
    });
    expect(composed.run).not.toHaveProperty("captureFacts");
  });

  it("rejects crossed navigation and unexpected composer fields", () => {
    const { input } = fixture();
    const composerInput = withoutMeasurements(input);
    const crossedNavigation = {
      ...input.navigationEvents,
      requestedNavigations: input.navigationEvents.requestedNavigations.map((navigation) => ({
        ...navigation,
        requestedDocumentHostname: "other.example",
      })),
    };
    expect(() => composePublicAuditRunV2({ ...composerInput, navigationEvents: crossedNavigation }))
      .toThrow("public_audit_run_composer_v2_invalid");
    expect(() => composePublicAuditRunV2({ ...composerInput, extra: true } as never))
      .toThrow("public_audit_run_composer_v2_invalid");
  });

  it("projects the validated bundle through measurements and published evidence without claiming recipient absence", () => {
    const { input, evidenceProjection } = fixture();

    expect(evidenceProjection.navigationEvents).toEqual(input.navigationEvents);
    expect(evidenceProjection.deterministicMeasurements).toEqual(input.deterministicMeasurements);
    expect(evidenceProjection).toMatchObject({ recipientObservationStatus: "unknown", dataFlows: [], evidence: [] });
  });

  it("rejects extra input and timestamps outside the canonical interval", () => {
    const { input } = fixture();
    const bundle = input.bundle;
    const navigationEvents = input.navigationEvents;
    expect(() => projectPublicAuditRunEvidenceV2({
      bundle, navigationEvents, startedAt: START, completedAt: END, extra: true,
    } as never)).toThrow("public_audit_run_evidence_projection_v2_invalid");
    expect(() => projectPublicAuditRunEvidenceV2({ bundle, navigationEvents, startedAt: END, completedAt: START }))
      .toThrow("public_audit_run_evidence_projection_v2_invalid");
  });

  it("returns incomplete without inventing a final destination when a baseline is unanswered", () => {
    const { input } = fixture();
    const run = assemblePublicAuditRunV2(input);

    expect(run).toMatchObject({ status: "incomplete", finalHostname: null, finalScheme: null });
    expect(run.stages.find(({ stage }) => stage === "navigation"))
      .toEqual({ stage: "navigation", state: "incomplete", causeCode: "baseline_response_missing" });
    expect(run.coverage).toMatchObject({
      essentialObservationStatus: "incomplete",
      unobserved: expect.arrayContaining([expect.objectContaining({ controlId: "DS-NAV-01", stage: "navigation" })]),
    });
    expect(JSON.stringify(run)).not.toContain("deterministicFacts");
  });

  it("derives only an agreeing common destination and preserves observed 404/5xx responses", () => {
    const { input } = fixture();
    setMatchingNavigationProjection(input, {
      reject: { status: 404, hostname: "example.org" },
      accept_withdraw: { status: 503, hostname: "example.org" },
    });

    const run = assemblePublicAuditRunV2(input);

    expect(run.finalHostname).toBe("example.org");
    expect(run.finalScheme).toBe("https");
    expect(run.navigationEvents.requestedNavigations.map(({ requestedDocumentStatusCode }) => requestedDocumentStatusCode))
      .toEqual([404, 503]);
    expect(run.status).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "navigation")?.state).toBe("complete");
  });

  it("marks divergent destinations incomplete and does not project either destination as final", () => {
    const { input } = fixture();
    setMatchingNavigationProjection(input, {
      reject: { status: 200, hostname: "example.org" },
      accept_withdraw: { status: 200, hostname: "landing.example.org" },
    });

    const run = assemblePublicAuditRunV2(input);

    expect(run).toMatchObject({ status: "incomplete", finalHostname: null, finalScheme: null });
    expect(run.stages.find(({ stage }) => stage === "navigation"))
      .toEqual({ stage: "navigation", state: "incomplete", causeCode: "baseline_destination_diverged" });
  });

  it("names an unresolved baseline destination and keeps coverage IDs unique", () => {
    const { input } = fixture();
    setMatchingNavigationProjection(input, {
      reject: { status: 302, hostname: null },
      accept_withdraw: { status: 200, hostname: "example.org" },
    });
    input.coverage.observedControlIds.push("DS-HTTP-01");

    const run = assemblePublicAuditRunV2(input);

    expect(run.stages.find(({ stage }) => stage === "navigation"))
      .toEqual({ stage: "navigation", state: "incomplete", causeCode: "baseline_destination_unresolved" });
    expect(run.coverage.unobserved).toContainEqual({
      controlId: "DS-NAV-01", stage: "navigation", causeCode: "baseline_destination_unresolved",
    });
  });

  it("rejects crossed run/request identities and unvalidated capture bundles", () => {
    const { input } = fixture();
    expect(() => assemblePublicAuditRunV2({ ...input, runId: "123e4567-e89b-42d3-a456-426614174099" }))
      .toThrow("public_audit_run_assembler_v2_invalid");
    expect(() => assemblePublicAuditRunV2({
      ...input,
      deterministicMeasurements: { ...input.deterministicMeasurements, requestId: "123e4567-e89b-42d3-a456-426614174099" },
    })).toThrow("public_audit_run_assembler_v2_invalid");
    expect(() => assemblePublicAuditRunV2({ ...input, bundle: { ...input.bundle } }))
      .toThrow("public_audit_run_assembler_v2_invalid");
    expect(() => assemblePublicAuditRunV2({ ...input, unexpected: "ignored data" } as PublicAuditRunAssemblerV2Input))
      .toThrow("public_audit_run_assembler_v2_invalid");
  });

  it("rejects a structurally valid navigation projection that does not match this bundle", () => {
    const { input } = fixture();
    input.navigationEvents = baselineEvents({
      reject: { status: 200, hostname: "example.org" },
      accept_withdraw: { status: 200, hostname: "example.org" },
    });

    expect(() => assemblePublicAuditRunV2(input)).toThrow("public_audit_run_assembler_v2_invalid");
  });
});

function fixture() {
  const bundle = createPublicAuditCaptureBundleV2(makeBundleInput());
  const navigationEvents = baselineEvents({
    reject: { status: null, hostname: null },
    accept_withdraw: { status: null, hostname: null },
  });
  const evidenceProjection = projectPublicAuditRunEvidenceV2({ bundle, navigationEvents, startedAt: START, completedAt: END });
  const deterministicMeasurements = evidenceProjection.deterministicMeasurements;
  const stages: PublicAuditRunV2["stages"] = [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "incomplete", causeCode: "capture_timeout" },
    { stage: "consent", state: "incomplete", causeCode: "capture_timeout" },
    { stage: "deterministic_checks", state: "incomplete", causeCode: "capture_timeout" },
    { stage: "luna_analysis", state: "skipped", causeCode: "capture_timeout" },
    { stage: "persistence", state: "skipped", causeCode: "capture_timeout" },
  ];
  const input: PublicAuditRunAssemblerV2Input = {
    bundle,
    navigationEvents,
    deterministicMeasurements,
    runId: IDENTITY.runId,
    hostname: IDENTITY.requestedHostname,
    startedAt: START,
    completedAt: END,
    status: "incomplete",
    profileVersion: "public-audit-v1",
    deterministicRulesVersion: "public-deterministic-rules-v1",
    lunaModelVersion: null,
    stages,
    consentStates: {
      before_consent: "unavailable", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable",
    },
    sources: [],
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: [{ controlId: "DS-DNS-01", stage: "capture", causeCode: "capture_timeout" }],
      essentialObservationStatus: "incomplete",
    },
  };
  return {
    input,
    evidenceProjection,
  };
}

function withoutMeasurements(input: PublicAuditRunAssemblerV2Input): PublicAuditRunComposerV2Input {
  const result = { ...input } as Partial<PublicAuditRunAssemblerV2Input>;
  delete result.deterministicMeasurements;
  return result as PublicAuditRunComposerV2Input;
}

function setMatchingNavigationProjection(
  input: PublicAuditRunAssemblerV2Input,
  baselines: Parameters<typeof baselineEvents>[0],
): void {
  input.bundle = createPublicAuditCaptureBundleV2(makeBundleInput(createNavigationFacts(baselines)));
  const ids = input.navigationEvents.requestedNavigations.map(({ navigationId }) => navigationId);
  let idIndex = 0;
  input.navigationEvents = projectPublicAuditNavigationFactsToEventsV1({
    facts: input.bundle.navigationFacts,
    startedAt: START,
    completedAt: END,
    createId: () => ids[idIndex++] ?? "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  });
  const evidenceProjection = projectPublicAuditRunEvidenceV2({
    bundle: input.bundle,
    navigationEvents: input.navigationEvents,
    startedAt: START,
    completedAt: END,
  });
  input.deterministicMeasurements = evidenceProjection.deterministicMeasurements;
}

function baselineEvents(input: {
  reject: { status: number | null; hostname: string | null };
  accept_withdraw: { status: number | null; hostname: string | null };
}) {
  return {
    navigationEventsVersion: "public-audit-navigation-events-v1" as const,
    requestedNavigations: (["reject", "accept_withdraw"] as const).map((branch) => {
      const observation = input[branch];
      return {
        navigationId: branch === "reject"
          ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
          : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        branch,
        phase: "before_consent" as const,
        checkpoint: "initial" as const,
        requestedDocumentHostname: IDENTITY.requestedHostname,
      requestedDocumentStatusCode: observation.hostname !== null && observation.hostname !== IDENTITY.requestedHostname
        ? 302 : observation.status,
      requestedDocumentObservedAt: observation.status === null ? null : START,
        requestedDocumentScheme: "https" as const,
        finalHostname: observation.hostname,
        finalScheme: observation.hostname === null ? null : "https" as const,
      };
    }),
    redirectChain: (["reject", "accept_withdraw"] as const).flatMap((branch) => {
      const observation = input[branch];
      if (!observation.hostname || observation.hostname === IDENTITY.requestedHostname) return [];
      return [{
        navigationId: branch === "reject"
          ? "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
          : "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        branch,
        phase: "before_consent" as const,
        checkpoint: "initial" as const,
        sequence: 1,
        observedAt: "2026-12-11T10:00:01.000Z",
        fromHostname: IDENTITY.requestedHostname,
        fromScheme: "https" as const,
        toHostname: observation.hostname,
        toScheme: "https" as const,
        statusCode: 302,
        destinationStatusCode: observation.status,
        destinationObservedAt: observation.status === null ? null : "2026-12-11T10:00:02.000Z",
      }];
    }),
    documentNavigations: [],
  };
}

function makeBundleInput(navigationFactsEvents: unknown[] = []) {
  const phases = (branch: "reject" | "accept_withdraw") => {
    const definitions = branch === "reject"
      ? [["before_consent", ["initial"]], ["rejected", ["after_action"]]]
      : [["before_consent", ["initial"]], ["accepted", ["after_action", "after_reload"]],
        ["after_withdrawal", ["after_action", "after_reload"]]];
    return definitions.map(([phase, checkpoints]) => ({
      phase,
      checkpoints: (checkpoints as string[]).map((checkpoint) => ({
        checkpoint, status: "incomplete", observedAt: null, causeCode: "capture_timeout",
        sourceCauses: {
          network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
          tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable",
        },
      })),
      sources: { network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" },
      causes: {
        network: "capture_observation_incomplete", dns: "dns_metadata_unavailable",
        tls: "tls_metadata_unavailable", headers: "headers_metadata_unavailable",
      },
      events: [], dnsResolutions: [], tlsConnections: [],
      cookies: [], webStorage: [], thirdPartyRequests: [],
    }));
  };
  const attributions = [
    ["reject", "before_consent", "initial"], ["reject", "rejected", "after_action"],
    ["accept_withdraw", "before_consent", "initial"], ["accept_withdraw", "accepted", "after_action"],
    ["accept_withdraw", "accepted", "after_reload"], ["accept_withdraw", "after_withdrawal", "after_action"],
    ["accept_withdraw", "after_withdrawal", "after_reload"],
  ];
  const coverage = attributions.map(([branch, phase, checkpoint]) => ({
    branch, phase, checkpoint, status: "incomplete", causeCode: "capture_observation_incomplete",
  }));
  return {
    contractVersion: 2,
    ...IDENTITY,
    deterministicFacts: {
      contractVersion: 2,
      ...IDENTITY,
      captureComplete: false,
      captureCauseCode: "capture_timeout",
      branches: [{ branch: "reject", phases: phases("reject") },
        { branch: "accept_withdraw", phases: phases("accept_withdraw") }],
    },
    navigationFacts: {
      contractVersion: 2,
      ...IDENTITY,
      coverage,
      events: navigationFactsEvents,
    },
  };
}

function createNavigationFacts(baselines: Parameters<typeof baselineEvents>[0]): unknown[] {
  return (["reject", "accept_withdraw"] as const).flatMap((branch) => {
    const observation = baselines[branch];
    if (observation.status === null) return [];
    const redirected = observation.hostname !== null && observation.hostname !== IDENTITY.requestedHostname;
    const requestStatus = redirected ? 302 : observation.status;
    const requested = {
      branch,
      phase: "before_consent",
      checkpoint: "initial",
      sequence: 1,
      kind: "requested_document",
      observedAt: START,
      responseObservedAt: START,
      destinationStatusCode: null,
      destinationObservedAt: null,
      fromHostname: IDENTITY.requestedHostname,
      fromScheme: "https",
      toHostname: null,
      toScheme: null,
      statusCode: requestStatus,
      initiatorType: null,
      sourceSequence: null,
      destinationSequence: null,
    };
    if (!redirected && !(observation.status === 302 && observation.hostname === null)) return [requested];
    return [requested, {
      branch,
      phase: "before_consent",
      checkpoint: "initial",
      sequence: 2,
      kind: "http_redirect",
      observedAt: "2026-12-11T10:00:01.000Z",
      responseObservedAt: "2026-12-11T10:00:01.000Z",
      destinationStatusCode: redirected ? observation.status : null,
      destinationObservedAt: redirected ? "2026-12-11T10:00:02.000Z" : null,
      fromHostname: IDENTITY.requestedHostname,
      fromScheme: "https",
      toHostname: redirected ? observation.hostname : "unresolved.example.net",
      toScheme: "https",
      statusCode: 302,
      initiatorType: null,
      sourceSequence: 1,
      destinationSequence: 2,
    }];
  });
}
