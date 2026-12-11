import { describe, expect, it } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
  validatePublicAuditCaptureSessionBranchResultV1,
  type PublicAuditCaptureObservedSnapshotV1,
} from "./public-audit-capture-session-facts-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureProxyDnsFactsResponseV1 } from "./public-audit-capture-proxy-dns-control-protocol-v1.js";

const identity = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  hostname: "example.org",
};

describe("public audit capture session branch facts v1", () => {
  it("keeps reject and accept-withdraw baselines separate and aggregates them without deduplication", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ]);
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [
      snapshot("before_consent", 1, 300), snapshot("accepted", 2, 400), snapshot("accepted", 3, 500),
      snapshot("after_withdrawal", 4, 600), snapshot("after_withdrawal_reload", 5, 700),
    ]);

    expect(reject.branch).toBe("reject");
    expect(reject.deterministicFacts.phases[0]?.events[0]?.branch).toBe("reject");
    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "accepted")?.checkpoints).toEqual([]);
    expect(acceptWithdraw.deterministicFacts.phases[0]?.events[0]?.branch).toBe("accept_withdraw");
    validatePublicAuditCaptureSessionBranchResultV1(reject, identity);
    validatePublicAuditCaptureSessionBranchResultV1(acceptWithdraw, identity);

    const aggregate = aggregatePublicAuditCaptureSessionBranchResultsV1([reject, acceptWithdraw]);
    expect(aggregate.deterministicFacts.phases[0]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "initial", status: "complete", observedAt: "2026-12-10T12:00:00.100Z", causeCode: null },
      { branch: "accept_withdraw", checkpoint: "initial", status: "complete", observedAt: "2026-12-10T12:00:00.300Z", causeCode: null },
    ]);
    expect(aggregate.deterministicFacts.phases[0]?.events.map(({ branch, sequence }) => ({ branch, sequence })))
      .toEqual([{ branch: "reject", sequence: 1 }, { branch: "accept_withdraw", sequence: 2 }]);
    expect(aggregate.deterministicFacts.phases[0]?.events.map(({ documentSequence }) => documentSequence)).toEqual([1, 2]);
  });

  it("rejects complete snapshots without a canonical host-observed timestamp", () => {
    const complete = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100),
    ]);
    const invalid = structuredClone(complete);
    invalid.deterministicFacts.phases[0]!.checkpoints[0]!.observedAt = "2026-12-10T12:00:00+00:00";

    expect(() => validatePublicAuditCaptureSessionBranchResultV1(invalid, identity))
      .toThrow("public_audit_capture_session_facts_invalid");
  });

  it("rejects duplicate or out-of-order checkpoint timestamps in one browser branch", () => {
    const complete = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ]);
    const duplicate = structuredClone(complete);
    duplicate.deterministicFacts.phases[1]!.checkpoints[0]!.observedAt =
      duplicate.deterministicFacts.phases[0]!.checkpoints[0]!.observedAt;
    const reversed = structuredClone(complete);
    reversed.deterministicFacts.phases[1]!.checkpoints[0]!.observedAt = "2026-12-10T11:59:59.999Z";

    expect(() => validatePublicAuditCaptureSessionBranchResultV1(duplicate, identity))
      .toThrow("public_audit_capture_session_facts_invalid");
    expect(() => validatePublicAuditCaptureSessionBranchResultV1(reversed, identity))
      .toThrow("public_audit_capture_session_facts_invalid");
  });

  it("preserves real snapshots and marks quota-terminal and unstarted checkpoints incomplete", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(
      identity,
      "reject",
      [snapshot("before_consent", 1, 100)],
      "capture_budget_exceeded",
    );
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(
      identity,
      "accept_withdraw",
      [],
      "capture_budget_exceeded",
    );

    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "before_consent")?.checkpoints)
      .toEqual([{ branch: "reject", checkpoint: "initial", status: "complete", observedAt: "2026-12-10T12:00:00.100Z", causeCode: null }]);
    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "rejected")?.checkpoints)
      .toEqual([{ branch: "reject", checkpoint: "after_action", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded" }]);
    expect(reject.deterministicFacts.phases.flatMap(({ events }) => events)).toHaveLength(1);
    expect(reject.deterministicFacts.captureCauseCode).toBe("capture_budget_exceeded");

    expect(acceptWithdraw.deterministicFacts.phases.flatMap(({ events, dnsResolutions }) => [...events, ...dnsResolutions]))
      .toEqual([]);
    expect(acceptWithdraw.deterministicFacts.tlsConnections).toEqual([]);
    expect(acceptWithdraw.deterministicFacts.phases.find(({ phase }) => phase === "before_consent")?.checkpoints)
      .toEqual([{ branch: "accept_withdraw", checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded" }]);
    validatePublicAuditCaptureSessionBranchResultV1(reject, identity);
    validatePublicAuditCaptureSessionBranchResultV1(acceptWithdraw, identity);

    const aggregate = aggregatePublicAuditCaptureSessionBranchResultsV1([reject, acceptWithdraw]);
    expect(aggregate.captureComplete).toBe(false);
    expect(aggregate.captureCauseCode).toBe("capture_budget_exceeded");
    expect(aggregate.deterministicFacts.captureCauseCode).toBe("capture_budget_exceeded");
    expect(aggregate.deterministicFacts.phases[0]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "initial", status: "complete", observedAt: "2026-12-10T12:00:00.100Z", causeCode: null },
      { branch: "accept_withdraw", checkpoint: "initial", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded" },
    ]);
    expect(aggregate.deterministicFacts.phases[0]?.causes.network).toBe("capture_budget_exceeded");
    expect(aggregate.deterministicFacts.phases[0]?.events).toMatchObject([
      { branch: "reject", hostname: identity.hostname, phaseAtStart: "before_consent" },
    ]);
  });

  it("projects branch DNS observations to their captured phase and checkpoint", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ], dnsResponse("reject", [
      dnsObservation(1, 1, "before_consent", "initial", identity.hostname),
      dnsObservation(2, 2, "rejected", "after_action", "tracker.example.org"),
    ], 2));

    expect(reject.dnsAttemptsConsumed).toBe(2);
    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "before_consent")?.dnsResolutions)
      .toMatchObject([{ sequence: 1, branch: "reject", checkpoint: "initial", hostname: identity.hostname }]);
    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "rejected")?.dnsResolutions)
      .toMatchObject([{ sequence: 2, branch: "reject", checkpoint: "after_action", hostname: "tracker.example.org" }]);
    expect(reject.deterministicFacts.phases.find(({ phase }) => phase === "before_consent")?.sources.dns).toBe("complete");
  });

  it("keeps IPv4 plus AAAA classification unknown through branch and aggregate facts", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ], dnsResponse("reject", [
      {
        ...dnsObservation(1, 1, "before_consent", "initial", identity.hostname),
        aRecordCount: 1,
        aaaaRecordCount: 1,
        addressClass: "unknown",
      },
    ], 1));
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [
      snapshot("before_consent", 1, 300), snapshot("accepted", 2, 400), snapshot("accepted", 3, 500),
      snapshot("after_withdrawal", 4, 600), snapshot("after_withdrawal_reload", 5, 700),
    ], dnsResponse("accept_withdraw", [], 0));

    const aggregate = aggregatePublicAuditCaptureSessionBranchResultsV1([reject, acceptWithdraw]);
    expect(aggregate.deterministicFacts.phases[0]?.dnsResolutions).toMatchObject([{
      sequence: 1,
      branch: "reject",
      hostname: identity.hostname,
      status: "resolved",
      aRecordCount: 1,
      aaaaRecordCount: 1,
      addressClass: "unknown",
      authorization: "authorized",
    }]);
  });

  it("keeps DNS incomplete without a branch response and counts zero attempts", () => {
    const result = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ]);
    expect(result.dnsAttemptsConsumed).toBe(0);
    expect(result.deterministicFacts.phases.every(({ sources, causes, dnsResolutions }) =>
      sources.dns === "incomplete" && causes.dns === "dns_metadata_unavailable" && dnsResolutions.length === 0)).toBe(true);
  });

  it("validates DNS response identity and branch, rejects raw IP and extra fields", () => {
    const snapshots = [snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200)];
    expect(() => createPublicAuditCaptureSessionBranchResultV1(identity, "reject", snapshots, undefined,
      dnsResponse("accept_withdraw", [], 0)))
      .toThrow("public_audit_capture_session_facts_invalid");
    expect(() => createPublicAuditCaptureSessionBranchResultV1(identity, "reject", snapshots, undefined,
      dnsResponse("reject", [], 0, { analysisId: "123e4567-e89b-42d3-a456-426614174099" })))
      .toThrow("public_audit_capture_session_facts_invalid");
    const responseWithRawIp = dnsResponse("reject", [
      { ...dnsObservation(1, 1, "before_consent", "initial", identity.hostname), address: "203.0.113.8" },
    ], 1);
    expect(() => createPublicAuditCaptureSessionBranchResultV1(identity, "reject", snapshots, undefined, responseWithRawIp))
      .toThrow("public_audit_capture_session_facts_invalid");
  });

  it("carries per-branch attempt counts and rejects aggregate DNS usage over 400", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [], undefined,
      dnsResponse("reject", [], 300, { status: "incomplete", causeCode: "dns_observation_limit_exceeded" }));
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [], undefined,
      dnsResponse("accept_withdraw", [], 100, { status: "incomplete", causeCode: "dns_observation_limit_exceeded" }));
    expect(reject.dnsAttemptsConsumed).toBe(300);
    expect(acceptWithdraw.dnsAttemptsConsumed).toBe(100);
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV1([reject, {
      ...acceptWithdraw,
      dnsAttemptsConsumed: 101,
    }])).toThrow("public_audit_capture_session_facts_invalid");
    expect(aggregatePublicAuditCaptureSessionBranchResultsV1([reject, acceptWithdraw]).deterministicFacts.phases)
      .toBeDefined();
    expect(() => validatePublicAuditCaptureSessionBranchResultV1({ ...acceptWithdraw, dnsAttemptsConsumed: 301 }))
      .toThrow("public_audit_capture_session_facts_invalid");
  });

  it("renumbers branch DNS and TLS sequences deterministically and rejects cross-branch identity or order", () => {
    const reject = createPublicAuditCaptureSessionBranchResultV1(identity, "reject", [
      snapshot("before_consent", 1, 100), snapshot("rejected", 2, 200),
    ]);
    const acceptWithdraw = createPublicAuditCaptureSessionBranchResultV1(identity, "accept_withdraw", [
      snapshot("before_consent", 1, 300), snapshot("accepted", 2, 400), snapshot("accepted", 3, 500),
      snapshot("after_withdrawal", 4, 600), snapshot("after_withdrawal_reload", 5, 700),
    ]);
    for (const result of [reject, acceptWithdraw]) {
      const branch = result.branch;
      const phase = result.deterministicFacts.phases[0]!;
      phase.events[0]!.connectionSequence = 1;
      phase.dnsResolutions.push({
        branch, sequence: 1, checkpoint: "initial", hostname: "example.org", status: "resolution_failed",
        aRecordCount: null, aaaaRecordCount: null, addressClass: "unknown", authorization: "blocked",
      });
      result.dnsAttemptsConsumed = 1;
      result.deterministicFacts.tlsConnections.push({
        branch, connectionSequence: 1, hostname: "example.org", observedPhase: "before_consent", checkpoint: "initial",
        protocol: null, certificate: "unknown", hostnameMatch: "unknown",
      });
    }

    const aggregate = aggregatePublicAuditCaptureSessionBranchResultsV1([reject, acceptWithdraw]);
    expect(aggregate.deterministicFacts.phases[0]?.dnsResolutions.map(({ branch, sequence }) => ({ branch, sequence })))
      .toEqual([{ branch: "reject", sequence: 1 }, { branch: "accept_withdraw", sequence: 2 }]);
    expect(aggregate.deterministicFacts.phases[0]?.events.map(({ branch, connectionSequence }) => ({ branch, connectionSequence })))
      .toEqual([{ branch: "reject", connectionSequence: 1 }, { branch: "accept_withdraw", connectionSequence: 2 }]);
    expect(aggregate.deterministicFacts.tlsConnections.map(({ branch, connectionSequence }) => ({ branch, connectionSequence })))
      .toEqual([{ branch: "reject", connectionSequence: 1 }, { branch: "accept_withdraw", connectionSequence: 2 }]);

    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV1([acceptWithdraw, reject]))
      .toThrow("public_audit_capture_session_facts_invalid");
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV1([reject, { ...acceptWithdraw, runId: "123e4567-e89b-42d3-a456-426614174099" }]))
      .toThrow("public_audit_capture_session_facts_invalid");
    expect(() => aggregatePublicAuditCaptureSessionBranchResultsV1([reject, reject]))
      .toThrow("public_audit_capture_session_facts_invalid");
  });
});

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
    100: "2026-12-10T12:00:00.100Z", 200: "2026-12-10T12:00:00.200Z",
    300: "2026-12-10T12:00:00.300Z", 400: "2026-12-10T12:00:00.400Z",
    500: "2026-12-10T12:00:00.500Z", 600: "2026-12-10T12:00:00.600Z",
    700: "2026-12-10T12:00:00.700Z",
  };
  return { snapshot: rawSnapshot, observedAt: timestamps[startedAtMs]! };
}

function dnsResponse(
  branch: "reject" | "accept_withdraw",
  observations: Array<Record<string, unknown>>,
  attemptsConsumed: number,
  overrides: Record<string, unknown> = {},
): PublicAuditCaptureProxyDnsFactsResponseV1 {
  return {
    protocolVersion: 1,
    kind: "dns_facts",
    analysisId: identity.analysisId,
    runId: identity.runId,
    requestId: identity.requestId,
    branch,
    status: "complete",
    causeCode: null,
    attemptsConsumed,
    observations,
    ...overrides,
  } as PublicAuditCaptureProxyDnsFactsResponseV1;
}

function dnsObservation(
  localSequence: number,
  contextSequence: number,
  phase: string,
  checkpoint: string,
  hostname: string,
) {
  return {
    localSequence,
    contextSequence,
    phase,
    checkpoint,
    hostname,
    status: "resolved",
    aRecordCount: 1,
    aaaaRecordCount: 0,
    addressClass: "all_public",
    authorization: "authorized",
  };
}
