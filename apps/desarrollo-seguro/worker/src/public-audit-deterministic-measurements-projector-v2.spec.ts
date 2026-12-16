import { describe, expect, it } from "vitest";
import type { PublicAuditCaptureDeterministicFactsV2 } from "@desarrolloseguro/core";
import { projectPublicAuditDeterministicMeasurementsV2 } from "./public-audit-deterministic-measurements-projector-v2.js";

const START = "2026-12-11T10:00:00.000Z";
const END = "2026-12-11T10:01:00.000Z";
const EARLIER = "2026-12-11T10:00:10.000Z";
const LATER = "2026-12-11T10:00:20.000Z";

describe("public audit deterministic measurements projector v2", () => {
  it("projects complete deterministic sources and preserves a requested 404", () => {
    const context = completeContext();
    const first = projectPublicAuditDeterministicMeasurementsV2(context);
    const second = projectPublicAuditDeterministicMeasurementsV2(context);
    expect(first).toEqual(second);
    expect(first.evidence).toHaveLength(8);
    expect(first.evidence.filter((row) => row.kind === "http")).toMatchObject([
      { branch: "reject", transition: "initial", statusCode: 404, requestSequence: 1 },
      { branch: "accept_withdraw", transition: "initial", statusCode: 404, requestSequence: 1 },
    ]);
    expect(first.observations.find((row) => row.controlId === "DS-HTTP-01" && row.phase === "before_consent"))
      .toMatchObject({ status: "observed", outcome: "observed", causeCode: null });
    expect(new Set(first.evidence.map(({ evidenceRef }) => evidenceRef)).size).toBe(first.evidence.length);
  });

  it("uses the latest UTC evidence time across ordered branches", () => {
    const context = completeContext();
    setBaselineObservedAt(context, "reject", EARLIER);
    setBaselineObservedAt(context, "accept_withdraw", LATER);

    const result = projectPublicAuditDeterministicMeasurementsV2(context);

    expect(result.observations.filter((row) => row.phase === "before_consent")
      .every((row) => row.observedAt === LATER)).toBe(true);
  });

  it("keeps missing source evidence unknown and retains the declared cause", () => {
    const context = completeContext();
    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    setBaselineObservedAt(context, "reject", EARLIER);
    setBaselineObservedAt(context, "accept_withdraw", LATER);
    facts.branches[0].phases[0]!.dnsResolutions = [];
    facts.branches[0].phases[0]!.sources.dns = "incomplete";
    facts.branches[0].phases[0]!.causes.dns = "dns_metadata_unavailable";
    facts.branches[0].phases[0]!.checkpoints[0]!.sourceCauses.dns = "dns_metadata_unavailable";
    facts.captureComplete = false;
    facts.captureCauseCode = "capture_observation_incomplete";

    const result = projectPublicAuditDeterministicMeasurementsV2(context);
    expect(result.observations.find((row) => row.controlId === "DS-DNS-01" && row.phase === "before_consent"))
      .toMatchObject({ status: "unknown", outcome: "inconclusive", causeCode: "dns_metadata_unavailable", observedAt: LATER });
  });

  it("does not treat third-party DNS evidence as coverage for a missing requested hostname", () => {
    const context = completeContext();
    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    const baseline = facts.branches[0].phases[0]!;
    baseline.dnsResolutions = [{
      branch: "reject", sequence: 2, checkpoint: "initial", hostname: "tracker.example.net", status: "resolved",
      aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized", observedAt: START,
    }];
    baseline.events.push({
      branch: "reject", sequence: 2, documentSequence: null, connectionSequence: 2,
      phaseAtStart: "before_consent", checkpoint: "initial", responsePhase: "before_consent",
      hostname: "tracker.example.net", scheme: "https", method: "GET", resourceType: "script", isMainDocument: false,
      outcome: "completed", statusCode: 200, redirect: null, securityHeaders: null, observedAt: START,
    });

    const result = projectPublicAuditDeterministicMeasurementsV2(context);
    expect(result.observations.find((row) => row.controlId === "DS-DNS-01" && row.phase === "before_consent"))
      .toMatchObject({ status: "unknown", causeCode: "required_evidence_missing" });
  });

  it("rejects malformed or mismatched context without inventing evidence", () => {
    const context = completeContext();
    expect(() => projectPublicAuditDeterministicMeasurementsV2({ ...context, startedAt: "yesterday" }))
      .toThrow("public_audit_deterministic_measurements_projector_v2_invalid");
    const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
    facts.requestedHostname = "not a hostname";
    expect(() => projectPublicAuditDeterministicMeasurementsV2(context))
      .toThrow("public_audit_deterministic_measurements_projector_v2_invalid");
  });
});

function completeContext() {
  return {
    startedAt: START,
    completedAt: END,
    facts: makeFacts(),
    navigationEvents: {
      navigationEventsVersion: "public-audit-navigation-events-v1",
      requestedNavigations: ["reject", "accept_withdraw"].map((branch, index) => ({
        navigationId: index ? "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" : "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        branch, phase: "before_consent", checkpoint: "initial", requestedDocumentHostname: "example.org",
        requestedDocumentStatusCode: 404, requestedDocumentObservedAt: START, requestedDocumentScheme: "https",
        finalHostname: "example.org", finalScheme: "https",
      })),
      redirectChain: [], documentNavigations: [],
    },
  };
}

function setBaselineObservedAt(
  context: ReturnType<typeof completeContext>,
  branchName: "reject" | "accept_withdraw",
  observedAt: string,
): void {
  const facts = context.facts as PublicAuditCaptureDeterministicFactsV2;
  const branch = facts.branches.find((item) => item.branch === branchName)!;
  const baseline = branch.phases.find((phase) => phase.phase === "before_consent")!;
  for (const phase of branch.phases) {
    for (const checkpoint of phase.checkpoints) checkpoint.observedAt = observedAt;
  }
  baseline.events[0]!.observedAt = observedAt;
  baseline.dnsResolutions[0]!.observedAt = observedAt;
  baseline.tlsConnections[0]!.observedAt = observedAt;
  const navigation = context.navigationEvents.requestedNavigations.find((item) => item.branch === branchName)!;
  navigation.requestedDocumentObservedAt = observedAt;
}

function makeFacts(): PublicAuditCaptureDeterministicFactsV2 {
  const phases = (branch: "reject" | "accept_withdraw") => {
    const baseline = {
      phase: "before_consent",
      checkpoints: [{ checkpoint: "initial", status: "complete", observedAt: START, causeCode: null,
        sourceCauses: { network: null, dns: null, tls: null, headers: null } }],
      sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
      causes: { network: null, dns: null, tls: null, headers: null },
      events: [{
        branch, sequence: 1, documentSequence: 1, connectionSequence: 1, phaseAtStart: "before_consent",
        checkpoint: "initial", responsePhase: "before_consent", hostname: "example.org", scheme: "https",
        method: "GET",
        resourceType: "document", isMainDocument: true, outcome: "completed", statusCode: 404,
        redirect: null, securityHeaders: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true },
        observedAt: START,
      }],
      dnsResolutions: [{
        branch, sequence: 1, checkpoint: "initial", hostname: "example.org", status: "resolved",
        aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public", authorization: "authorized", observedAt: START,
      }],
      tlsConnections: [{
        branch, connectionSequence: 1, hostname: "example.org", observedPhase: "before_consent", checkpoint: "initial",
        protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match", observedAt: START,
      }],
      cookies: [], webStorage: [], thirdPartyRequests: [],
    };
    const remaining = branch === "reject" ? ["rejected"] : ["accepted", "after_withdrawal"];
    return [baseline, ...remaining.map((phase) => ({
      phase,
      checkpoints: (phase === "rejected" ? ["after_action"] : ["after_action", "after_reload"])
        .map((checkpoint) => ({ checkpoint, status: "complete", observedAt: START, causeCode: null,
          sourceCauses: { network: null, dns: null, tls: null, headers: null } })),
      sources: { network: "complete", dns: "complete", tls: "complete", headers: "complete" },
      causes: { network: null, dns: null, tls: null, headers: null }, events: [], dnsResolutions: [], tlsConnections: [],
      cookies: [], webStorage: [], thirdPartyRequests: [],
    }))];
  };
  return {
    contractVersion: 2,
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: "example.org", captureComplete: true, captureCauseCode: null,
    branches: [
      { branch: "reject", phases: phases("reject") },
      { branch: "accept_withdraw", phases: phases("accept_withdraw") },
    ],
  } as unknown as PublicAuditCaptureDeterministicFactsV2;
}
