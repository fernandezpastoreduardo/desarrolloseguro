import { describe, expect, it } from "vitest";
import {
  parsePublicAuditCaptureSessionCloseV1,
  parsePublicAuditCaptureSessionAcceptV1,
  parsePublicAuditCaptureSessionReloadAfterAcceptV1,
  parsePublicAuditCaptureSessionRejectV1,
  parsePublicAuditCaptureSessionResultV1,
  parsePublicAuditCaptureSessionStartV1,
  parsePublicAuditCaptureSessionSnapshotV1,
  parsePublicAuditCaptureSessionWithdrawV1,
  parsePublicAuditCaptureSessionWithdrawalResultV1,
  parsePublicAuditCaptureSessionReloadAfterWithdrawalV1,
} from "./public-audit-capture-session-protocol-v1.js";

const request = {
  protocolVersion: 1,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
};
const snapshot = {
  requestId: request.requestId,
  turnId: 1,
  snapshotId: "123e4567-e89b-42d3-a456-426614174002",
  phase: "before_consent" as const,
};
const rejection = {
  protocolVersion: 1,
  kind: "reject",
  ...snapshot,
  selection: {
    intent: "reject_optional",
    role: "button",
    label: "Reject optional cookies",
    nodeIndex: 2,
  },
};
const acceptance = {
  protocolVersion: 1,
  kind: "accept",
  ...snapshot,
  selection: {
    intent: "accept_all",
    role: "button",
    label: "Accept all cookies",
    nodeIndex: 2,
  },
};
const sessionSnapshot = {
  protocolVersion: 1,
  kind: "snapshot",
  requestId: request.requestId,
  turnId: 1,
  snapshotId: snapshot.snapshotId,
  phase: "before_consent",
  navigation: {
    status: "complete",
    causeCode: null,
    hostname: "example.org",
    finalHostname: "example.org",
    redirectChain: [],
    timeline: { events: [], complete: true, causeCode: null },
  },
  consentUi: {
    status: "complete",
    causeCode: null,
    phase: "before_consent",
    viewport: { width: 1440, height: 900 },
    screenshotBase64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
    nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
  },
};

describe("public audit capture session protocol v1", () => {
  it("parses a start command using the existing normalized capture request", () => {
    expect(parsePublicAuditCaptureSessionStartV1({
      protocolVersion: 1,
      kind: "start",
      request,
    })).toEqual(request);
  });

  it("binds a one-time rejection command to the current snapshot identity", () => {
    expect(parsePublicAuditCaptureSessionRejectV1(rejection, snapshot)).toEqual({
      protocolVersion: 1,
      kind: "reject",
      requestId: request.requestId,
      turnId: 1,
      snapshotId: "123e4567-e89b-42d3-a456-426614174002",
      phase: "before_consent",
      selection: rejection.selection,
    });
  });

  it("binds one exact accept-all command to the same current snapshot identity", () => {
    expect(parsePublicAuditCaptureSessionAcceptV1(acceptance, snapshot)).toMatchObject({
      kind: "accept",
      requestId: request.requestId,
      turnId: 1,
      snapshotId: snapshot.snapshotId,
      phase: "before_consent",
      selection: acceptance.selection,
    });
    expect(() => parsePublicAuditCaptureSessionAcceptV1({ ...acceptance, selection: rejection.selection }, snapshot))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionAcceptV1({ ...acceptance, extra: true }, snapshot))
      .toThrow("public_audit_capture_session_command_invalid");
  });

  it("parses a bounded baseline snapshot without retaining unknown fields", () => {
    expect(parsePublicAuditCaptureSessionSnapshotV1(sessionSnapshot, request)).toEqual(sessionSnapshot);
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({ ...sessionSnapshot, rawTraffic: "secret" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({
      ...sessionSnapshot,
      phase: "accepted",
      consentUi: { ...sessionSnapshot.consentUi, phase: "accepted" },
    }, request)).toThrow("public_audit_capture_session_event_invalid");
  });

  it("accepts only the second-turn rejected snapshot for the same analysis", () => {
    const rejected = {
      ...sessionSnapshot,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174003",
      phase: "rejected",
      consentUi: { ...sessionSnapshot.consentUi, phase: "rejected" },
    };
    expect(parsePublicAuditCaptureSessionSnapshotV1(rejected, request)).toEqual(rejected);
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({ ...rejected, turnId: 1 }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({
      ...rejected,
      requestId: "123e4567-e89b-42d3-a456-426614174001",
    }, request)).toThrow("public_audit_capture_session_event_invalid");
  });

  it("accepts an accepted snapshot only on turn two for the same analysis", () => {
    const accepted = {
      ...sessionSnapshot,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174004",
      phase: "accepted",
      consentUi: { ...sessionSnapshot.consentUi, phase: "accepted" },
    };
    expect(parsePublicAuditCaptureSessionSnapshotV1(accepted, request)).toEqual(accepted);
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({ ...accepted, turnId: 1 }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("binds one post-acceptance reload to the exact accepted snapshot", () => {
    const accepted = {
      requestId: request.requestId,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174004",
      phase: "accepted" as const,
    };
    const reload = {
      protocolVersion: 1,
      kind: "reload_after_accept",
      ...accepted,
    };
    expect(parsePublicAuditCaptureSessionReloadAfterAcceptV1(reload, accepted)).toEqual(reload);
    expect(() => parsePublicAuditCaptureSessionReloadAfterAcceptV1({ ...reload, turnId: 1 }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterAcceptV1({ ...reload, phase: "before_consent" }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterAcceptV1({ ...reload, snapshotId: "stale" }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterAcceptV1({ ...reload, extra: true }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
  });

  it("binds one withdrawal command only to the reloaded accepted snapshot on turn three", () => {
    const accepted = {
      requestId: request.requestId,
      turnId: 3,
      snapshotId: "123e4567-e89b-42d3-a456-426614174005",
      phase: "accepted" as const,
    };
    const withdraw = {
      protocolVersion: 1,
      kind: "withdraw",
      ...accepted,
      selection: { intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 4 },
    };
    expect(parsePublicAuditCaptureSessionWithdrawV1(withdraw, accepted)).toEqual(withdraw);
    expect(parsePublicAuditCaptureSessionWithdrawV1({
      ...withdraw,
      selection: { ...withdraw.selection, intent: "reject_all" },
    }, accepted).selection.intent).toBe("reject_all");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({ ...withdraw, turnId: 2 }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({ ...withdraw, phase: "before_consent" }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({ ...withdraw, snapshotId: "stale" }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({ ...withdraw, requestId: "other" }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({
      ...withdraw,
      selection: { ...withdraw.selection, intent: "manage_preferences" },
    }, accepted)).toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1({ ...withdraw, extra: true }, accepted))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawV1(withdraw, { ...accepted, turnId: 2 }))
      .toThrow("public_audit_capture_session_command_invalid");
  });

  it("parses a withdrawal result only with the matching after-withdrawal turn-four snapshot", () => {
    const afterWithdrawal = {
      ...sessionSnapshot,
      turnId: 4,
      snapshotId: "123e4567-e89b-42d3-a456-426614174006",
      phase: "after_withdrawal",
      consentUi: { ...sessionSnapshot.consentUi, phase: "after_withdrawal" },
      navigation: {
        ...sessionSnapshot.navigation,
        timeline: {
          ...sessionSnapshot.navigation.timeline,
          events: [],
        },
      },
    };
    const result = {
      protocolVersion: 1,
      kind: "result",
      requestId: request.requestId,
      turnId: 3,
      status: "applied",
      phase: "after_withdrawal",
      causeCode: null,
      snapshot: afterWithdrawal,
    };
    expect(parsePublicAuditCaptureSessionWithdrawalResultV1(result, request)).toEqual(result);
    expect(() => parsePublicAuditCaptureSessionWithdrawalResultV1({ ...result, snapshot: { ...afterWithdrawal, turnId: 3 } }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionWithdrawalResultV1({ ...result, snapshot: { ...afterWithdrawal, phase: "accepted" } }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(parsePublicAuditCaptureSessionWithdrawalResultV1({
      ...result,
      status: "not_applied",
      causeCode: "consent_control_stale",
      snapshot: null,
    }, request)).toMatchObject({ status: "not_applied", causeCode: "consent_control_stale", snapshot: null });
    expect(() => parsePublicAuditCaptureSessionWithdrawalResultV1({ ...result, status: "not_applied" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("binds one post-withdrawal reload to the exact turn-four snapshot and accepts turn five", () => {
    const afterWithdrawal = {
      requestId: request.requestId,
      turnId: 4,
      snapshotId: "123e4567-e89b-42d3-a456-426614174006",
      phase: "after_withdrawal" as const,
    };
    const reload = {
      protocolVersion: 1,
      kind: "reload_after_withdrawal",
      ...afterWithdrawal,
    };
    expect(parsePublicAuditCaptureSessionReloadAfterWithdrawalV1(reload, afterWithdrawal)).toEqual(reload);
    expect(() => parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({ ...reload, turnId: 3 }, afterWithdrawal))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({ ...reload, snapshotId: "stale" }, afterWithdrawal))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({ ...reload, phase: "accepted" }, afterWithdrawal))
      .toThrow("public_audit_capture_session_command_invalid");
    expect(() => parsePublicAuditCaptureSessionReloadAfterWithdrawalV1({ ...reload, extra: true }, afterWithdrawal))
      .toThrow("public_audit_capture_session_command_invalid");
    const reloaded = {
      ...sessionSnapshot,
      turnId: 5,
      snapshotId: "123e4567-e89b-42d3-a456-426614174007",
      phase: "after_withdrawal_reload",
      consentUi: { ...sessionSnapshot.consentUi, phase: "after_withdrawal_reload" },
    };
    expect(parsePublicAuditCaptureSessionSnapshotV1(reloaded, request)).toEqual(reloaded);
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({ ...reloaded, turnId: 4 }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("accepts a third-turn accepted snapshot only after the accepted turn", () => {
    const reloaded = {
      ...sessionSnapshot,
      turnId: 3,
      snapshotId: "123e4567-e89b-42d3-a456-426614174005",
      phase: "accepted",
      consentUi: { ...sessionSnapshot.consentUi, phase: "accepted" },
    };
    expect(parsePublicAuditCaptureSessionSnapshotV1(reloaded, request)).toEqual(reloaded);
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({ ...reloaded, phase: "rejected", consentUi: { ...reloaded.consentUi, phase: "rejected" } }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("parses a correlated applied result with its rejected snapshot", () => {
    const rejected = {
      ...sessionSnapshot,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174003",
      phase: "rejected",
      consentUi: { ...sessionSnapshot.consentUi, phase: "rejected" },
    };
    const result = {
      protocolVersion: 1,
      kind: "result",
      requestId: request.requestId,
      turnId: 2,
      status: "applied",
      phase: "rejected",
      causeCode: null,
      snapshot: rejected,
    };
    expect(parsePublicAuditCaptureSessionResultV1(result, request)).toEqual(result);
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, requestId: "other" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, snapshot: { ...rejected, phase: "accepted" } }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, extra: "secret" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("parses an applied acceptance only with a matching accepted snapshot", () => {
    const accepted = {
      ...sessionSnapshot,
      turnId: 2,
      snapshotId: "123e4567-e89b-42d3-a456-426614174004",
      phase: "accepted",
      consentUi: { ...sessionSnapshot.consentUi, phase: "accepted" },
    };
    const result = {
      protocolVersion: 1,
      kind: "result",
      requestId: request.requestId,
      turnId: 2,
      status: "applied",
      phase: "accepted",
      causeCode: null,
      snapshot: accepted,
    };
    expect(parsePublicAuditCaptureSessionResultV1(result, request)).toEqual(result);
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, snapshot: { ...accepted, phase: "rejected" } }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("accepts only allowlisted non-applied results without a rejected snapshot", () => {
    const result = {
      protocolVersion: 1,
      kind: "result",
      requestId: request.requestId,
      turnId: 2,
      status: "not_applied",
      phase: "before_consent",
      causeCode: "consent_control_stale",
      snapshot: null,
    };
    expect(parsePublicAuditCaptureSessionResultV1(result, request)).toEqual(result);
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, causeCode: "private error / secret" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
    expect(() => parsePublicAuditCaptureSessionResultV1({ ...result, phase: "rejected" }, request))
      .toThrow("public_audit_capture_session_event_invalid");
  });

  it("preserves a validated redirect chain and safe network event metadata", () => {
    const networkEvent = {
      phaseAtStart: "before_consent",
      responsePhase: "before_consent",
      responseAtMs: 10,
      phaseAtCompletion: "before_consent",
      startedAtMs: 1,
      completedAtMs: 12,
      hostname: "example.org",
      method: "GET",
      resourceType: "document",
      requestContentType: null,
      requestDeclaredContentLength: null,
      responseStatus: 302,
      responseContentType: "text/html",
      responseContentLength: 0,
      redirectedFromHostname: null,
      redirectToHostname: "final.example.net",
      redirectFollowed: true,
      blockedByAudit: false,
      failed: false,
      requestCookieNames: ["session_id"],
      responseCookieNames: ["consent_state"],
    };
    const redirected = {
      ...sessionSnapshot,
      navigation: {
        ...sessionSnapshot.navigation,
        finalHostname: "final.example.net",
        redirectChain: [{ fromHostname: "example.org", toHostname: "final.example.net", statusCode: 302 }],
        timeline: { events: [networkEvent], complete: true, causeCode: null },
      },
    };

    expect(parsePublicAuditCaptureSessionSnapshotV1(redirected, request)).toMatchObject({
      navigation: {
        finalHostname: "final.example.net",
        redirectChain: [{ statusCode: 302 }],
        timeline: { events: [{ requestCookieNames: ["session_id"], responseCookieNames: ["consent_state"] }] },
      },
    });
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({
      ...redirected,
      navigation: { ...redirected.navigation, redirectChain: [{
        fromHostname: "attacker.example", toHostname: "final.example.net", statusCode: 302,
      }] },
    }, request)).toThrow("public_audit_capture_session_event_invalid");
  });

  it("represents incomplete observations with an explicit stage cause", () => {
    const incomplete = {
      ...sessionSnapshot,
      navigation: {
        ...sessionSnapshot.navigation,
        status: "incomplete",
        causeCode: "capture_timeout",
        timeline: { events: [], complete: false, causeCode: "network_metadata_unavailable" },
      },
    };
    expect(parsePublicAuditCaptureSessionSnapshotV1(incomplete, request).navigation)
      .toMatchObject({ status: "incomplete", causeCode: "capture_timeout", timeline: { complete: false } });
    expect(() => parsePublicAuditCaptureSessionSnapshotV1({
      ...incomplete,
      navigation: { ...incomplete.navigation, causeCode: null },
    }, request)).toThrow("public_audit_capture_session_event_invalid");
  });

  it.each([
    ["another run", { ...rejection, requestId: "123e4567-e89b-42d3-a456-426614174001" }],
    ["a stale snapshot", { ...rejection, snapshotId: "snapshot_old" }],
    ["another phase", { ...rejection, phase: "accepted" }],
    ["an extra URL", { ...rejection, url: "https://attacker.example" }],
    ["a non-rejection intent", { ...rejection, selection: { ...rejection.selection, intent: "accept_all" } }],
    ["a granular toggle", { ...rejection, selection: { ...rejection.selection, role: "checkbox" } }],
    ["a selector injection", { ...rejection, selection: { ...rejection.selection, selector: "body" } }],
    ["an invalid index", { ...rejection, selection: { ...rejection.selection, nodeIndex: 256 } }],
  ])("rejects %s before the browser can act", (_reason, input) => {
    expect(() => parsePublicAuditCaptureSessionRejectV1(input, snapshot))
      .toThrow("public_audit_capture_session_command_invalid");
  });

  it("validates close against the session run and next turn", () => {
    expect(parsePublicAuditCaptureSessionCloseV1({
      protocolVersion: 1,
      kind: "close",
      requestId: request.requestId,
      turnId: 2,
    }, { requestId: request.requestId, turnId: 2 })).toEqual({
      protocolVersion: 1,
      kind: "close",
      requestId: request.requestId,
      turnId: 2,
    });
    expect(() => parsePublicAuditCaptureSessionCloseV1({
      protocolVersion: 1,
      kind: "close",
      requestId: request.requestId,
      turnId: 1,
    }, { requestId: request.requestId, turnId: 2 })).toThrow("public_audit_capture_session_command_invalid");
  });
});
