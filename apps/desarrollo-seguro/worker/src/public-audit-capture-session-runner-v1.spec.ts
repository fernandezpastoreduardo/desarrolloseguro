import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditConsentRejectionActionResultV1 } from "./public-audit-consent-rejection-action-v1.js";
import type { PublicAuditConsentAcceptanceActionResultV1 } from "./public-audit-consent-acceptance-action-v1.js";
import {
  runPublicAuditCaptureSessionProtocolV1,
  type PublicAuditCaptureSessionDriverV1,
} from "./public-audit-capture-session-runner-v1.js";

const request = {
  protocolVersion: 1,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/",
};
const startLine = JSON.stringify({ protocolVersion: 1, kind: "start", request });
const selection = { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 2 };
const acceptance = { intent: "accept_all" as const, role: "button" as const, label: "Accept all cookies", nodeIndex: 3 };
const baseline = makeSnapshot("before_consent", 1, "123e4567-e89b-42d3-a456-426614174001");
const rejected = makeSnapshot("rejected", 2, "123e4567-e89b-42d3-a456-426614174002");
const accepted = makeSnapshot("accepted", 2, "123e4567-e89b-42d3-a456-426614174003");
const acceptedAfterReload = makeSnapshot("accepted", 3, "123e4567-e89b-42d3-a456-426614174004");
const afterWithdrawal = makeSnapshot("after_withdrawal", 4, "123e4567-e89b-42d3-a456-426614174005");
const afterWithdrawalReload = makeSnapshot("after_withdrawal_reload", 5, "123e4567-e89b-42d3-a456-426614174006");
const withdrawalSelection = { intent: "withdraw" as const, role: "button" as const, label: "Withdraw consent", nodeIndex: 4 };

function makeSnapshot(
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload",
  turnId: 1 | 2 | 3 | 4 | 5,
  snapshotId: string,
): PublicAuditCaptureSessionSnapshotV1 {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: request.requestId,
    turnId,
    snapshotId,
    phase,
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
      phase,
      viewport: { width: 1280, height: 800 },
      screenshotBase64: "iVBORw0KGgo=",
      nodes: [{ role: "button", text: "Reject optional cookies", states: { disabled: false } }],
    },
  };
}

function driverWith(options: {
  rejectionStatus?: "applied" | "not_applied" | "uncertain";
  acceptanceStatus?: "applied" | "not_applied" | "uncertain";
  rejectedSnapshot?: PublicAuditCaptureSessionSnapshotV1;
  reloadedSnapshot?: PublicAuditCaptureSessionSnapshotV1;
} = {}) {
  const calls: string[] = [];
  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: vi.fn(async () => { calls.push("navigate"); return baseline; }),
    reject: vi.fn(async (): Promise<PublicAuditConsentRejectionActionResultV1> => {
      calls.push("reject");
      if (options.rejectionStatus === "uncertain") {
        return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
      }
      if (options.rejectionStatus === "not_applied") {
        return { status: "not_applied", phase: "before_consent", causeCode: "consent_control_stale" };
      }
      return { status: "applied", phase: "rejected", causeCode: null };
    }),
    accept: vi.fn(async (): Promise<PublicAuditConsentAcceptanceActionResultV1> => {
      calls.push("accept");
      if (options.acceptanceStatus === "uncertain") {
        return { status: "uncertain", phase: "before_consent", causeCode: "consent_action_outcome_uncertain" };
      }
      if (options.acceptanceStatus === "not_applied") {
        return { status: "not_applied", phase: "before_consent", causeCode: "consent_control_stale" };
      }
      return { status: "applied", phase: "accepted", causeCode: null };
    }),
    setRejectedPhase: vi.fn(async () => { calls.push("phase:rejected"); }),
    rejectedSnapshot: vi.fn(async () => { calls.push("snapshot:rejected"); return options.rejectedSnapshot ?? rejected; }),
    setAcceptedPhase: vi.fn(async () => { calls.push("phase:accepted"); }),
    acceptedSnapshot: vi.fn(async () => { calls.push("snapshot:accepted"); return accepted; }),
    reloadAfterAccept: vi.fn(async () => { calls.push("reload:accepted"); return options.reloadedSnapshot ?? acceptedAfterReload; }),
    withdraw: vi.fn(async () => { calls.push("withdraw"); return { status: "applied" as const, causeCode: null }; }),
    setWithdrawnPhase: vi.fn(async () => { calls.push("phase:withdrawn"); }),
    withdrawnSnapshot: vi.fn(async () => { calls.push("snapshot:withdrawn"); return afterWithdrawal; }),
    reloadAfterWithdrawal: vi.fn(async () => { calls.push("reload:withdrawal"); return afterWithdrawalReload; }),
    close: vi.fn(async () => { calls.push("close"); }),
  };
  return { calls, driver };
}

describe("public audit capture session runner v1", () => {
  it("runs baseline, one bound rejection, and one rejected snapshot in order", async () => {
    const { calls, driver } = driverWith();
    const outputs: unknown[] = [];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify({
        protocolVersion: 1, kind: "reject", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection,
      }),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "rejected", causeCode: null });
    expect(calls).toEqual(["navigate", "reject", "phase:rejected", "snapshot:rejected", "close"]);
    expect(outputs).toEqual([baseline, expect.objectContaining({ status: "applied", phase: "rejected", snapshot: rejected })]);
    expect(driver.reject).toHaveBeenCalledWith(selection, baseline.consentUi);
  });

  it("runs baseline, acceptance, and a correlated optional reload in the same session", async () => {
    const { calls, driver } = driverWith();
    const outputs: unknown[] = [];
    const commands = [
      {
        protocolVersion: 1, kind: "accept", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection: acceptance,
      },
      {
        protocolVersion: 1, kind: "reload_after_accept", requestId: request.requestId, turnId: 2,
        snapshotId: accepted.snapshotId, phase: "accepted",
      },
      { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 4 },
    ];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "accepted_reloaded", causeCode: null });
    expect(calls).toEqual(["navigate", "accept", "phase:accepted", "snapshot:accepted", "reload:accepted", "close"]);
    expect(outputs).toEqual([
      baseline,
      expect.objectContaining({ status: "applied", phase: "accepted", snapshot: accepted }),
      acceptedAfterReload,
    ]);
    expect(driver.accept).toHaveBeenCalledWith(acceptance, baseline.consentUi);
    expect(driver.setRejectedPhase).not.toHaveBeenCalled();
  });

  it("waits for the proxy phase acknowledgement before capturing the next snapshot", async () => {
    const { driver, calls } = driverWith();
    let markPhaseStarted!: () => void;
    let releasePhase!: () => void;
    const phaseStarted = new Promise<void>((resolve) => { markPhaseStarted = resolve; });
    const phaseGate = new Promise<void>((resolve) => { releasePhase = resolve; });
    driver.setAcceptedPhase = vi.fn(async () => {
      markPhaseStarted();
      await phaseGate;
      calls.push("phase:accepted:acknowledged");
    });
    const commands = [{
      protocolVersion: 1, kind: "accept", requestId: request.requestId, turnId: 1,
      snapshotId: baseline.snapshotId, phase: "before_consent", selection: acceptance,
    }, { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 3 }];
    const result = runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async () => undefined,
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    await phaseStarted;
    expect(driver.acceptedSnapshot).not.toHaveBeenCalled();
    releasePhase();
    await result;
    expect(calls.indexOf("phase:accepted:acknowledged")).toBeLessThan(calls.indexOf("snapshot:accepted"));
  });

  it("reloads once after an applied withdrawal and captures a distinct turn-five phase", async () => {
    const { calls, driver } = driverWith();
    const outputs: unknown[] = [];
    const commands = [
      { protocolVersion: 1, kind: "accept", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection: acceptance },
      { protocolVersion: 1, kind: "reload_after_accept", requestId: request.requestId, turnId: 2,
        snapshotId: accepted.snapshotId, phase: "accepted" },
      { protocolVersion: 1, kind: "withdraw", requestId: request.requestId, turnId: 3,
        snapshotId: acceptedAfterReload.snapshotId, phase: "accepted", selection: withdrawalSelection },
      { protocolVersion: 1, kind: "reload_after_withdrawal", requestId: request.requestId, turnId: 4,
        snapshotId: afterWithdrawal.snapshotId, phase: "after_withdrawal" },
      { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 6 },
    ];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "withdrawal_reloaded", causeCode: null });
    expect(calls).toEqual(["navigate", "accept", "phase:accepted", "snapshot:accepted", "reload:accepted",
      "withdraw", "phase:withdrawn", "snapshot:withdrawn", "reload:withdrawal", "close"]);
    expect(outputs).toContainEqual(afterWithdrawalReload);
    expect(driver.withdraw).toHaveBeenCalledWith(withdrawalSelection, acceptedAfterReload.consentUi);
    expect(driver.reloadAfterWithdrawal).toHaveBeenCalledOnce();
  });

  it("can close after acceptance without requesting a reload", async () => {
    const { calls, driver } = driverWith();
    const commands = [
      {
        protocolVersion: 1, kind: "accept", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection: acceptance,
      },
      { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 3 },
    ];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async () => undefined,
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "accepted", causeCode: null });
    expect(driver.reloadAfterAccept).not.toHaveBeenCalled();
    expect(calls.at(-1)).toBe("close");
  });

  it("rejects a reload command after rejection", async () => {
    const { driver } = driverWith();
    const commands = [
      {
        protocolVersion: 1, kind: "reject", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection,
      },
      {
        protocolVersion: 1, kind: "reload_after_accept", requestId: request.requestId, turnId: 2,
        snapshotId: rejected.snapshotId, phase: "accepted",
      },
    ];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async () => undefined,
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });
    expect(result).toEqual({ status: "rejected", causeCode: null });
    expect(driver.reloadAfterAccept).not.toHaveBeenCalled();
    expect(commands).toHaveLength(1);
  });

  it("does not report accepted-reloaded when the essential reload observation is incomplete", async () => {
    const incompleteReload = {
      ...acceptedAfterReload,
      navigation: {
        ...acceptedAfterReload.navigation,
        status: "incomplete" as const,
        causeCode: "capture_observation_incomplete",
      },
    };
    const { driver } = driverWith({ reloadedSnapshot: incompleteReload });
    const commands = [
      {
        protocolVersion: 1, kind: "accept", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection: acceptance,
      },
      {
        protocolVersion: 1, kind: "reload_after_accept", requestId: request.requestId, turnId: 2,
        snapshotId: accepted.snapshotId, phase: "accepted",
      },
      { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 4 },
    ];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify(commands.shift()),
      sendLine: async () => undefined,
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "uncertain", causeCode: "capture_observation_incomplete" });
  });

  it("closes without clicking when the session receives close", async () => {
    const { calls, driver } = driverWith();
    const outputs: unknown[] = [];
    await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify({ protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 2 }),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(calls).toEqual(["navigate", "close"]);
    expect(driver.reject).not.toHaveBeenCalled();
    expect(outputs).toEqual([baseline]);
  });

  it("fails closed on a stale snapshot and always closes the browser driver", async () => {
    const { calls, driver } = driverWith();
    const rejectedLine = JSON.stringify({
      protocolVersion: 1, kind: "reject", requestId: request.requestId, turnId: 1,
      snapshotId: "123e4567-e89b-42d3-a456-426614174099", phase: "before_consent", selection,
    });
    await expect(runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => rejectedLine,
      sendLine: async () => undefined,
      openDriver: async () => driver,
      signal: new AbortController().signal,
    })).rejects.toThrow("public_audit_capture_session_command_invalid");

    expect(calls).toEqual(["navigate", "close"]);
    expect(driver.reject).not.toHaveBeenCalled();
  });

  it("does not mark a click uncertainty as rejected", async () => {
    const { calls, driver } = driverWith({ rejectionStatus: "uncertain" });
    const outputs: unknown[] = [];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify({
        protocolVersion: 1, kind: "reject", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection,
      }),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "uncertain", causeCode: "consent_action_outcome_uncertain" });
    expect(calls).toEqual(["navigate", "reject", "close"]);
    expect(driver.setRejectedPhase).not.toHaveBeenCalled();
    expect(outputs[1]).toMatchObject({ status: "uncertain", phase: "before_consent", snapshot: null });
  });

  it("does not authorize a click when an essential baseline observation is incomplete", async () => {
    const incomplete = {
      ...baseline,
      navigation: { ...baseline.navigation, status: "incomplete" as const, causeCode: "capture_timeout" },
      consentUi: { ...baseline.consentUi, status: "incomplete" as const, causeCode: "capture_budget_exceeded" as const, screenshotBase64: null },
    };
    const { calls, driver } = driverWith();
    driver.navigate = vi.fn(async () => incomplete);
    const outputs: unknown[] = [];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => JSON.stringify({
        protocolVersion: 1, kind: "reject", requestId: request.requestId, turnId: 1,
        snapshotId: baseline.snapshotId, phase: "before_consent", selection,
      }),
      sendLine: async (line) => { outputs.push(JSON.parse(line) as unknown); },
      openDriver: async () => driver,
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "not_applied", causeCode: "consent_capture_unavailable" });
    expect(calls).toEqual(["close"]);
    expect(driver.reject).not.toHaveBeenCalled();
    expect(outputs[1]).toMatchObject({ status: "not_applied", phase: "before_consent", causeCode: "consent_capture_unavailable" });
  });
});
