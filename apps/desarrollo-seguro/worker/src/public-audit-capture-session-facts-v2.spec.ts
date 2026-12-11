import { describe, expect, it } from "vitest";
import { parsePublicAuditCaptureDeterministicFactsV2 } from "@desarrolloseguro/core";
import {
  createPublicAuditCaptureSessionBranchResultV1,
  type PublicAuditCaptureObservedSnapshotV1,
  type PublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import { aggregatePublicAuditCaptureSessionBranchResultsV2 } from "./public-audit-capture-session-facts-v2.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  hostname: "example.org",
};

describe("public audit capture session facts v2 assembly", () => {
  it("preserves both baselines, original per-branch sequences, and exact checkpoint times", () => {
    const [reject, acceptWithdraw] = completeBranches();
    const result = aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]);
    const facts = parsePublicAuditCaptureDeterministicFactsV2(result.deterministicFacts);

    expect(result).toMatchObject({
      contractVersion: 2,
      analysisId: identity.analysisId,
      runId: identity.runId,
      requestId: identity.requestId,
      requestedHostname: identity.hostname,
      captureComplete: false,
      captureCauseCode: "capture_observation_incomplete",
    });
    expect(facts.branches.map(({ branch }) => branch)).toEqual(["reject", "accept_withdraw"]);
    expect(facts.branches[0].phases[0]?.checkpoints).toEqual([{
      checkpoint: "initial", status: "complete", observedAt: at(100), causeCode: null,
      sourceCauses: { network: null, dns: "dns_metadata_unavailable", tls: "tls_metadata_unavailable", headers: null },
    }]);
    expect(facts.branches[1].phases[0]?.checkpoints).toEqual([{
      checkpoint: "initial", status: "complete", observedAt: at(300), causeCode: null,
      sourceCauses: { network: null, dns: "dns_metadata_unavailable", tls: "tls_metadata_unavailable", headers: null },
    }]);
    expect(facts.branches[0].phases[0]?.events).toMatchObject([{
      branch: "reject", sequence: 1, documentSequence: 1, observedAt: at(100),
    }]);
    expect(facts.branches[1].phases[0]?.events).toMatchObject([{
      branch: "accept_withdraw", sequence: 1, documentSequence: 1, observedAt: at(300),
    }]);
    expect(facts.branches[0].phases.map(({ phase }) => phase)).toEqual(["before_consent", "rejected"]);
    expect(facts.branches[1].phases.map(({ phase }) => phase)).toEqual([
      "before_consent", "accepted", "after_withdrawal",
    ]);
  });

  it("copies DNS and TLS evidence with their exact checkpoint time without marking missing TLS complete", () => {
    const [reject, acceptWithdraw] = completeBranches();
    addPartialDnsAndTls(reject);
    const result = aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]);
    const facts = parsePublicAuditCaptureDeterministicFactsV2(result.deterministicFacts);
    const baseline = facts.branches[0].phases[0]!;

    expect(baseline.dnsResolutions).toMatchObject([{
      branch: "reject", sequence: 1, checkpoint: "initial", hostname: "example.org", observedAt: at(100),
    }]);
    expect(baseline.tlsConnections).toMatchObject([{
      branch: "reject", connectionSequence: 1, observedPhase: "before_consent",
      checkpoint: "initial", hostname: "example.org", observedAt: at(100),
    }]);
    expect(baseline.sources.tls).toBe("incomplete");
    expect(baseline.causes.tls).toBe("tls_metadata_unavailable");
  });

  it("enforces the shared DNS-attempt budget at 400 and rejects 401", () => {
    const [reject, acceptWithdraw] = completeBranches();
    const atLimit = [
      { ...reject, dnsAttemptsConsumed: 300 },
      { ...acceptWithdraw, dnsAttemptsConsumed: 100 },
    ];
    expect(aggregatePublicAuditCaptureSessionBranchResultsV2(atLimit).deterministicFacts.contractVersion).toBe(2);

    const overLimit = [atLimit[0]!, { ...atLimit[1]!, dnsAttemptsConsumed: 101 }];
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2(overLimit))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
  });

  it("rejects TLS evidence whose phase is outside its branch", () => {
    const [reject, acceptWithdraw] = completeBranches();
    addPartialDnsAndTls(reject);
    reject.deterministicFacts.tlsConnections[0]!.observedPhase = "accepted";

    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
  });

  it("rejects TLS evidence when its exact checkpoint has no observation timestamp", () => {
    const [reject, acceptWithdraw] = completeBranches();
    addPartialDnsAndTls(reject);
    const initial = reject.deterministicFacts.phases[0]!;
    initial.events = [];
    initial.checkpoints[0] = {
      ...initial.checkpoints[0]!, status: "incomplete", observedAt: null, causeCode: "capture_timeout",
    };

    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
  });

  it("rejects checkpoint timestamps that move backwards within a branch", () => {
    const [reject, acceptWithdraw] = completeBranches();
    acceptWithdraw.deterministicFacts.phases[2]!.checkpoints[0]!.observedAt = at(200);

    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
  });

  it("preserves incomplete checkpoints and terminal causes without using a synthetic timestamp", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [], "capture_timeout");
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [], "capture_timeout");
    const result = aggregatePublicAuditCaptureSessionBranchResultsV2([reject, acceptWithdraw]);
    const facts = parsePublicAuditCaptureDeterministicFactsV2(result.deterministicFacts);

    expect(facts.captureComplete).toBe(false);
    expect(facts.captureCauseCode).toBe("capture_timeout");
    expect(facts.branches[0].phases[0]?.checkpoints).toEqual([{
      checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_timeout",
      sourceCauses: {
        network: "capture_timeout", dns: "capture_timeout", tls: "capture_timeout", headers: "capture_timeout",
      },
    }]);
    expect(facts.branches.flatMap(({ phases }) => phases.flatMap(({ events, dnsResolutions, tlsConnections }) =>
      [...events, ...dnsResolutions, ...tlsConnections]))).toEqual([]);
  });

  it("rejects branch order, duplicates, and identity or hostname mismatches", () => {
    const [reject, acceptWithdraw] = completeBranches();

    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([acceptWithdraw, reject]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, reject]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
    for (const mismatch of [
      withIdentity(acceptWithdraw, "analysisId", "123e4567-e89b-42d3-a456-426614174099"),
      withIdentity(acceptWithdraw, "runId", "123e4567-e89b-42d3-a456-426614174099"),
      withIdentity(acceptWithdraw, "requestId", "123e4567-e89b-42d3-a456-426614174099"),
      withIdentity(acceptWithdraw, "requestedHostname", "other.example.org"),
    ]) {
      expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, mismatch]))
        .toThrow("public_audit_capture_session_facts_v2_invalid");
    }
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV2([reject, { ...acceptWithdraw, unexpected: true }]))
      .toThrow("public_audit_capture_session_facts_v2_invalid");
  });
});

function withIdentity(
  branch: PublicAuditCaptureSessionBranchResultV1,
  field: "analysisId" | "runId" | "requestId" | "requestedHostname",
  value: string,
): PublicAuditCaptureSessionBranchResultV1 {
  if (field === "analysisId") return { ...branch, analysisId: value };
  if (field === "runId") return { ...branch, runId: value };
  if (field === "requestId") return {
    ...branch,
    requestId: value,
    deterministicFacts: { ...branch.deterministicFacts, requestId: value },
  };
  return {
    ...branch,
    requestedHostname: value,
    deterministicFacts: { ...branch.deterministicFacts, requestedHostname: value },
  };
}

function completeBranches(): [PublicAuditCaptureSessionBranchResultV1, PublicAuditCaptureSessionBranchResultV1] {
  const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
    snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
  ]);
  const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [
    snapshot("before_consent", 1, 300), snapshot("accepted", 2, 400), snapshot("accepted", 3, 500),
    snapshot("after_withdrawal", 4, 600), snapshot("after_withdrawal_reload", 5, 700),
  ]);
  return [reject, acceptWithdraw];
}

function addPartialDnsAndTls(result: PublicAuditCaptureSessionBranchResultV1): void {
  result.dnsAttemptsConsumed = 1;
  result.deterministicFacts.phases[0]!.dnsResolutions.push({
    branch: result.branch,
    sequence: 1,
    checkpoint: "initial",
    hostname: identity.hostname,
    status: "resolved",
    aRecordCount: 1,
    aaaaRecordCount: 0,
    addressClass: "all_public",
    authorization: "authorized",
  });
  result.deterministicFacts.tlsConnections.push({
    branch: result.branch,
    connectionSequence: 1,
    hostname: identity.hostname,
    observedPhase: "before_consent",
    checkpoint: "initial",
    protocol: "TLSv1.3",
    certificate: "valid",
    hostnameMatch: "match",
  });
}

function snapshot(
  phase: PublicAuditCaptureSessionSnapshotV1["phase"],
  turnId: PublicAuditCaptureSessionSnapshotV1["turnId"],
  startedAtMs: number,
): PublicAuditCaptureObservedSnapshotV1 {
  const networkPhase = phase === "after_withdrawal" || phase === "after_withdrawal_reload" ? "withdrawn" : phase;
  const rawSnapshot: PublicAuditCaptureSessionSnapshotV1 = {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: identity.requestId,
    turnId,
    snapshotId: `123e4567-e89b-42d3-a456-4266141740${String(turnId + 40).padStart(2, "0")}`,
    phase,
    navigation: {
      status: "complete",
      causeCode: null,
      hostname: identity.hostname,
      finalHostname: identity.hostname,
      redirectChain: [],
      timeline: {
        complete: true,
        causeCode: null,
        events: [{
          phaseAtStart: networkPhase,
          responsePhase: networkPhase,
          responseAtMs: startedAtMs + 1,
          phaseAtCompletion: networkPhase,
          startedAtMs,
          completedAtMs: startedAtMs + 2,
          hostname: identity.hostname,
          scheme: "https",
          method: "GET",
          resourceType: "document",
          requestContentType: null,
          requestDeclaredContentLength: null,
          responseStatus: 200,
          responseContentType: "text/html",
          responseContentLength: 100,
          redirectedFromHostname: null,
          redirectToHostname: null,
          redirectToScheme: null,
          securityHeaders: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: true },
          redirectFollowed: false,
          blockedByAudit: false,
          failed: false,
          requestCookieNames: [],
          responseCookieNames: [],
        }],
      },
    },
    consentUi: {} as PublicAuditCaptureSessionSnapshotV1["consentUi"],
  };
  const timestamps: Record<number, string> = {
    100: at(100), 200: at(200), 300: at(300), 400: at(400), 500: at(500), 600: at(600), 700: at(700),
  };
  return { snapshot: rawSnapshot, observedAt: timestamps[startedAtMs]! };
}

function at(millis: number): string {
  return `2026-12-10T12:00:00.${String(millis).padStart(3, "0")}Z`;
}
