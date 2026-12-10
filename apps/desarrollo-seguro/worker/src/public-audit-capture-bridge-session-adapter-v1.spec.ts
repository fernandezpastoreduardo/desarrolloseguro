import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureBridgeSessionCommandV1 } from "./public-audit-capture-bridge-protocol-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { openPublicAuditCaptureBridgeSessionAdapterV1 } from "./public-audit-capture-bridge-session-adapter-v1.js";

const hostname = "example.org";
const internalRequestId = "123e4567-e89b-42d3-a456-426614174000";
const bridgeRequestId = "123e4567-e89b-42d3-a456-426614174010";
const bridgeSnapshotIds = [
  "123e4567-e89b-42d3-a456-426614174011",
  "123e4567-e89b-42d3-a456-426614174012",
  "123e4567-e89b-42d3-a456-426614174013",
  "123e4567-e89b-42d3-a456-426614174014",
];
const image1 = "iVBORw0KGgoBAg==";
const image2 = "iVBORw0KGgoDAw==";
const image3 = "iVBORw0KGgoEBA==";
const image4 = "iVBORw0KGgoFBQ==";
const image5 = "iVBORw0KGgoGBA==";

function makeSnapshot(
  turnId: 1 | 2 | 3 | 4 | 5,
  phase: PublicAuditCaptureSessionSnapshotV1["phase"],
  snapshotIndex: number,
): PublicAuditCaptureSessionSnapshotV1 {
  const image = [image1, image2, image3, image4, image5][snapshotIndex] as string;
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: internalRequestId,
    turnId,
    snapshotId: `123e4567-e89b-42d3-a456-4266141740${20 + snapshotIndex}`,
    phase,
    navigation: {
      status: "complete",
      causeCode: null,
      hostname,
      finalHostname: hostname,
      redirectChain: [],
      timeline: { events: [], complete: true, causeCode: null },
    },
    consentUi: {
      status: "complete",
      causeCode: null,
      phase,
      viewport: { width: 1280, height: 800 },
      screenshotBase64: image,
      nodes: [{ role: "button", text: `Consent state ${snapshotIndex}`, states: {} }],
    },
  };
}

function makeDriver() {
  const snapshots = [
    makeSnapshot(1, "before_consent", 0),
    makeSnapshot(2, "accepted", 1),
    makeSnapshot(3, "accepted", 2),
    makeSnapshot(4, "after_withdrawal", 3),
    makeSnapshot(5, "after_withdrawal_reload", 4),
  ];
  let step = 0;
  const next = vi.fn(async () => snapshots[step++]!);
  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: next,
    reject: vi.fn(async () => ({ status: "applied" as const, phase: "rejected" as const, causeCode: null })),
    accept: vi.fn(async () => ({ status: "applied" as const, phase: "accepted" as const, causeCode: null })),
    setRejectedPhase: vi.fn(),
    rejectedSnapshot: vi.fn(async () => makeSnapshot(2, "rejected", 1)),
    setAcceptedPhase: vi.fn(),
    acceptedSnapshot: vi.fn(async () => snapshots[1]!),
    reloadAfterAccept: vi.fn(async () => snapshots[2]!),
    withdraw: vi.fn(async () => ({ status: "applied" as const, causeCode: null })),
    setWithdrawnPhase: vi.fn(),
    withdrawnSnapshot: vi.fn(async () => snapshots[3]!),
    reloadAfterWithdrawal: vi.fn(async () => snapshots[4]!),
    close: vi.fn(async () => undefined),
  };
  return { driver, snapshots };
}

function command(
  kind: PublicAuditCaptureBridgeSessionCommandV1["kind"],
  turnId: 1 | 2 | 3 | 4,
  snapshotId: string,
  phase: "before_consent" | "accepted" | "after_withdrawal",
): PublicAuditCaptureBridgeSessionCommandV1 {
  const envelope = { protocolVersion: 1 as const, requestId: bridgeRequestId, turnId, snapshotId, phase };
  if (kind === "accept") return { ...envelope, kind, phase: "before_consent", selection: {
    intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 0,
  } };
  if (kind === "reject") return { ...envelope, kind, phase: "before_consent", selection: {
    intent: "reject_all", role: "button", label: "Reject all", nodeIndex: 0,
  } };
  if (kind === "reload_after_accept") return { ...envelope, kind, turnId: 2, phase: "accepted" };
  if (kind === "withdraw") return { ...envelope, kind, turnId: 3, phase: "accepted", selection: {
    intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0,
  } };
  return { ...envelope, kind, turnId: 4, phase: "after_withdrawal" };
}

describe("public audit capture bridge session adapter v1", () => {
  it("maps accept, reload, withdrawal, and reload across the exact legacy snapshots", async () => {
    const { driver, snapshots } = makeDriver();
    const opener = vi.fn(async () => driver);
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, opener);

    const before = await session.captureSnapshot(new AbortController().signal);
    expect(before).toMatchObject({ phase: "before_consent", turnId: 1, nodes: snapshots[0]!.consentUi.nodes });
    expect(before.png.toString("base64")).toBe(image1);
    const accept = command("accept", 1, bridgeSnapshotIds[0]!, "before_consent");
    await expect(session.apply(accept, new AbortController().signal)).resolves.toEqual({ status: "applied", causeCode: null });
    expect(driver.accept).toHaveBeenCalledWith((accept as Extract<PublicAuditCaptureBridgeSessionCommandV1, { kind: "accept" }>).selection, snapshots[0]!.consentUi);
    expect(driver.setAcceptedPhase).toHaveBeenCalledOnce();

    const accepted = await session.captureSnapshot(new AbortController().signal);
    expect(accepted).toMatchObject({ phase: "accepted", turnId: 2 });
    expect(accepted.png.toString("base64")).toBe(image2);
    await session.apply(command("reload_after_accept", 2, bridgeSnapshotIds[1]!, "accepted"), new AbortController().signal);
    const acceptedReload = await session.captureSnapshot(new AbortController().signal);
    expect(acceptedReload).toMatchObject({ phase: "accepted", turnId: 3 });
    expect(acceptedReload.png.toString("base64")).toBe(image3);

    const withdraw = command("withdraw", 3, bridgeSnapshotIds[2]!, "accepted") as Extract<PublicAuditCaptureBridgeSessionCommandV1, { kind: "withdraw" }>;
    await session.apply(withdraw, new AbortController().signal);
    expect(driver.withdraw).toHaveBeenCalledWith(withdraw.selection, snapshots[2]!.consentUi);
    expect(driver.setWithdrawnPhase).toHaveBeenCalledOnce();
    const withdrawn = await session.captureSnapshot(new AbortController().signal);
    expect(withdrawn).toMatchObject({ phase: "after_withdrawal", turnId: 4 });
    expect(withdrawn.png.toString("base64")).toBe(image4);

    await session.apply(command("reload_after_withdrawal", 4, bridgeSnapshotIds[3]!, "after_withdrawal"), new AbortController().signal);
    const withdrawalReload = await session.captureSnapshot(new AbortController().signal);
    expect(withdrawalReload).toMatchObject({ phase: "after_withdrawal_reload", turnId: 5 });
    expect(withdrawalReload.png.toString("base64")).toBe(image5);
    await session.close();
    await session.close();
    expect(driver.close).toHaveBeenCalledOnce();
    expect(opener).toHaveBeenCalledOnce();
    expect(opener).toHaveBeenCalledWith(hostname, expect.any(AbortSignal));
  });

  it("maps a rejection and emits the rejected snapshot without reusing its prior image", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, async () => driver);
    const before = await session.captureSnapshot(new AbortController().signal);
    const reject = command("reject", 1, bridgeSnapshotIds[0]!, "before_consent");
    await expect(session.apply(reject, new AbortController().signal)).resolves.toEqual({ status: "applied", causeCode: null });
    expect(driver.reject).toHaveBeenCalledWith((reject as Extract<PublicAuditCaptureBridgeSessionCommandV1, { kind: "reject" }>).selection, expect.objectContaining({ phase: "before_consent" }));
    expect(driver.setRejectedPhase).toHaveBeenCalledOnce();
    const rejected = await session.captureSnapshot(new AbortController().signal);
    expect(rejected).toMatchObject({ phase: "rejected", turnId: 2 });
    expect(rejected.png).not.toBe(before.png);
    expect(rejected.png.toString("base64")).toBe(image2);
    await session.close();
  });

  it("rejects commands that do not match the retained phase and turn", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, async () => driver);
    await session.captureSnapshot(new AbortController().signal);
    await expect(session.apply(command("withdraw", 3, bridgeSnapshotIds[0]!, "accepted"), new AbortController().signal))
      .rejects.toThrow("public_audit_capture_bridge_session_correlation_invalid");
    expect(driver.withdraw).not.toHaveBeenCalled();
    await session.close();
  });

  it("rejects a changed bridge request ID after the first correlated command", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, async () => driver);
    await session.captureSnapshot(new AbortController().signal);
    await session.apply(command("accept", 1, bridgeSnapshotIds[0]!, "before_consent"), new AbortController().signal);
    await session.captureSnapshot(new AbortController().signal);
    const reload = command("reload_after_accept", 2, bridgeSnapshotIds[1]!, "accepted");
    const changedRequest = { ...reload, requestId: "123e4567-e89b-42d3-a456-426614174099" };
    await expect(session.apply(changedRequest, new AbortController().signal))
      .rejects.toThrow("public_audit_capture_bridge_session_correlation_invalid");
    expect(driver.reloadAfterAccept).not.toHaveBeenCalled();
    await session.close();
  });

  it("does not expose incomplete navigation or UI captures", async () => {
    const { driver } = makeDriver();
    driver.navigate = vi.fn(async () => ({
      ...makeSnapshot(1, "before_consent", 0),
      consentUi: {
        ...makeSnapshot(1, "before_consent", 0).consentUi,
        status: "incomplete" as const,
        causeCode: "capture_budget_exceeded" as const,
        screenshotBase64: null,
      },
    }));
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, async () => driver);
    await expect(session.captureSnapshot(new AbortController().signal)).rejects.toThrow("capture_budget_exceeded");
    expect(driver.close).not.toHaveBeenCalled();
    await session.close();
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("cleans the driver on abort and refuses later operations", async () => {
    const { driver } = makeDriver();
    const controller = new AbortController();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, controller.signal, async () => driver);
    await session.captureSnapshot(controller.signal);
    controller.abort();
    await session.close();
    expect(driver.close).toHaveBeenCalledOnce();
    await expect(session.captureSnapshot(controller.signal)).rejects.toThrow("request_aborted");
    await expect(session.apply(command("accept", 1, bridgeSnapshotIds[0]!, "before_consent"), controller.signal))
      .rejects.toThrow("request_aborted");
    expect(driver.accept).not.toHaveBeenCalled();
    expect(driver.navigate).toHaveBeenCalledOnce();
  });

  it("releases session state after a failed cleanup and keeps close idempotent", async () => {
    const { driver } = makeDriver();
    driver.close = vi.fn(async () => { throw new Error("cleanup failed"); });
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, new AbortController().signal, async () => driver);
    await session.captureSnapshot(new AbortController().signal);

    await expect(session.close()).rejects.toThrow("cleanup failed");
    await expect(session.close()).rejects.toThrow("cleanup failed");
    await expect(session.captureSnapshot(new AbortController().signal))
      .rejects.toThrow("public_audit_capture_bridge_session_closed");
    expect(driver.close).toHaveBeenCalledOnce();
    expect(driver.navigate).toHaveBeenCalledOnce();
  });
});
