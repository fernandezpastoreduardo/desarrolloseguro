import { describe, expect, it } from "vitest";
import {
  aggregatePublicAuditCaptureSessionBranchResultsV1,
  createPublicAuditCaptureSessionBranchResultV1,
  validatePublicAuditCaptureSessionBranchResultV1,
} from "./public-audit-capture-session-facts-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";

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
      { branch: "reject", checkpoint: "initial", status: "complete", causeCode: null },
      { branch: "accept_withdraw", checkpoint: "initial", status: "complete", causeCode: null },
    ]);
    expect(aggregate.deterministicFacts.phases[0]?.events.map(({ branch, sequence }) => ({ branch, sequence })))
      .toEqual([{ branch: "reject", sequence: 1 }, { branch: "accept_withdraw", sequence: 2 }]);
    expect(aggregate.deterministicFacts.phases[0]?.events.map(({ documentSequence }) => documentSequence)).toEqual([1, 2]);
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
): PublicAuditCaptureSessionSnapshotV1 {
  const networkPhase = phase === "after_withdrawal" || phase === "after_withdrawal_reload" ? "withdrawn" : phase;
  return {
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
}
