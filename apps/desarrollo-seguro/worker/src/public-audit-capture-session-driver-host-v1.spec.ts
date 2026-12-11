import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureDuplexProcessV1 } from "./public-audit-capture-duplex-process-v1.js";
import { openPublicAuditCaptureSessionDriverHostV1 } from "./public-audit-capture-session-driver-host-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";

const request = {
  protocolVersion: 1 as const,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/",
};
const rejectSelection = {
  intent: "reject_optional" as const,
  role: "button" as const,
  label: "Reject optional cookies",
  nodeIndex: 2,
};
const acceptSelection = {
  intent: "accept_all" as const,
  role: "button" as const,
  label: "Accept all cookies",
  nodeIndex: 2,
};
const withdrawSelection = {
  intent: "withdraw" as const,
  role: "button" as const,
  label: "Withdraw consent",
  nodeIndex: 3,
};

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
      hostname: request.hostname,
      finalHostname: request.hostname,
      redirectChain: [],
      timeline: { events: [], complete: true, causeCode: null },
    },
    consentUi: {
      status: "complete",
      causeCode: null,
      phase,
      viewport: { width: 1280, height: 800 },
      screenshotBase64: "iVBORw0KGgo=",
      nodes: [{ role: "button", text: "Consent control", states: { disabled: false } }],
    },
  };
}

const baseline = makeSnapshot("before_consent", 1, "123e4567-e89b-42d3-a456-426614174001");
const rejected = makeSnapshot("rejected", 2, "123e4567-e89b-42d3-a456-426614174002");
const accepted = makeSnapshot("accepted", 2, "123e4567-e89b-42d3-a456-426614174003");
const acceptedReload = makeSnapshot("accepted", 3, "123e4567-e89b-42d3-a456-426614174004");
const withdrawn = makeSnapshot("after_withdrawal", 4, "123e4567-e89b-42d3-a456-426614174005");
const withdrawnReload = makeSnapshot("after_withdrawal_reload", 5, "123e4567-e89b-42d3-a456-426614174006");

describe("public audit capture session host driver v1", () => {
  it("drives start, acceptance, reload, withdrawal, snapshots, and turn-six close", async () => {
    const duplex = makeDuplex([
      baseline,
      result("accepted", accepted),
      acceptedReload,
      withdrawalResult(withdrawn),
      withdrawnReload,
    ]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });

    expect(await driver.navigate()).toEqual(baseline);
    await expect(driver.accept(acceptSelection, baseline.consentUi)).resolves.toEqual({
      status: "applied", phase: "accepted", causeCode: null,
    });
    driver.setAcceptedPhase();
    expect(await driver.acceptedSnapshot()).toEqual(accepted);
    expect(await driver.reloadAfterAccept()).toEqual(acceptedReload);
    await expect(driver.withdraw(withdrawSelection, acceptedReload.consentUi)).resolves.toEqual({
      status: "applied", causeCode: null,
    });
    driver.setWithdrawnPhase();
    expect(await driver.withdrawnSnapshot()).toEqual(withdrawn);
    expect(await driver.reloadAfterWithdrawal()).toEqual(withdrawnReload);
    await driver.close();
    await driver.close();

    expect(duplex.sent.map((line) => JSON.parse(line) as { kind: string; turnId?: number })).toEqual([
      { protocolVersion: 1, kind: "start", request },
      expect.objectContaining({ kind: "accept", turnId: 1 }),
      expect.objectContaining({ kind: "reload_after_accept", turnId: 2 }),
      expect.objectContaining({ kind: "withdraw", turnId: 3 }),
      expect.objectContaining({ kind: "reload_after_withdrawal", turnId: 4 }),
      { protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 6 },
    ]);
    expect(duplex.close).toHaveBeenCalledOnce();
    expect(duplex.terminate).not.toHaveBeenCalled();
  });

  it("retains a rejected snapshot and closes after the child has completed its branch", async () => {
    const duplex = makeDuplex([baseline, result("rejected", rejected)]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });
    const first = await driver.navigate();
    await expect(driver.reject(rejectSelection, first.consentUi)).resolves.toEqual({
      status: "applied", phase: "rejected", causeCode: null,
    });
    driver.setRejectedPhase();
    expect(await driver.rejectedSnapshot()).toEqual(rejected);
    await driver.close();

    expect(duplex.sent.map((line) => JSON.parse(line) as { kind: string })).toEqual([
      expect.objectContaining({ kind: "start" }),
      expect.objectContaining({ kind: "reject" }),
    ]);
    expect(duplex.close).toHaveBeenCalledOnce();
  });

  it("sends a turn-two close when the caller declines an action", async () => {
    const duplex = makeDuplex([baseline]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });
    await driver.navigate();
    await driver.close();

    expect(JSON.parse(duplex.sent.at(-1) ?? "{}")).toMatchObject({ kind: "close", turnId: 2 });
    expect(duplex.close).toHaveBeenCalledOnce();
  });

  it("rejects a response with mismatched correlation and terminates the child", async () => {
    const duplex = makeDuplex([{
      ...baseline,
      requestId: "123e4567-e89b-42d3-a456-426614174099",
    }]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });

    await expect(driver.navigate()).rejects.toThrow("public_audit_capture_session_event_invalid");
    expect(duplex.terminate).toHaveBeenCalledOnce();
    await driver.close();
    expect(duplex.terminate).toHaveBeenCalledOnce();
  });

  it("rejects out-of-order operations and stale captures", async () => {
    const duplex = makeDuplex([baseline]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });
    const snapshot = await driver.navigate();
    await expect(driver.reject(rejectSelection, {
      ...snapshot.consentUi,
      phase: "rejected",
    })).rejects.toThrow("public_audit_capture_session_state_invalid");
    expect(duplex.terminate).toHaveBeenCalledOnce();
  });

  it("rejects out-of-order reload before a baseline and terminates the child", async () => {
    const duplex = makeDuplex([baseline]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({
      request, duplex, signal: new AbortController().signal,
    });
    await expect(driver.reloadAfterAccept()).rejects.toThrow("public_audit_capture_session_state_invalid");
    expect(duplex.terminate).toHaveBeenCalledOnce();
  });

  it("terminates once on cancellation and keeps close idempotent", async () => {
    const controller = new AbortController();
    const duplex = makeDuplex([]);
    const driver = await openPublicAuditCaptureSessionDriverHostV1({ request, duplex, signal: controller.signal });
    controller.abort();
    controller.abort();

    await driver.close();
    await driver.close();
    expect(duplex.terminate).toHaveBeenCalledOnce();
    expect(duplex.close).not.toHaveBeenCalled();
  });
});

function result(phase: "accepted" | "rejected", snapshot: ReturnType<typeof makeSnapshot>) {
  return {
    protocolVersion: 1,
    kind: "result",
    requestId: request.requestId,
    turnId: 2,
    status: "applied",
    phase,
    causeCode: null,
    snapshot,
  };
}

function withdrawalResult(snapshot: ReturnType<typeof makeSnapshot>) {
  return {
    protocolVersion: 1,
    kind: "result",
    requestId: request.requestId,
    turnId: 3,
    status: "applied",
    phase: "after_withdrawal",
    causeCode: null,
    snapshot,
  };
}

function makeDuplex(messages: unknown[]) {
  const pending = messages.map((message) => JSON.stringify(message));
  const duplex: PublicAuditCaptureDuplexProcessV1 & { sent: string[] } = {
    sent: [],
    sendLine: vi.fn(async (line: string) => { duplex.sent.push(line); }),
    receiveLine: vi.fn(async () => {
      const line = pending.shift();
      if (line === undefined) throw new Error("public_audit_capture_duplex_child_closed");
      return line;
    }),
    close: vi.fn(async () => undefined),
    terminate: vi.fn(async () => undefined),
  };
  return duplex;
}
