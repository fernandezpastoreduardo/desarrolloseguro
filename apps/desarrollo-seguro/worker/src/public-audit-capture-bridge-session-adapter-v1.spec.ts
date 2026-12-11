import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureBridgeSessionCommandV1 } from "./public-audit-capture-bridge-protocol-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import { openPublicAuditCaptureBridgeSessionAdapterV1 } from "./public-audit-capture-bridge-session-adapter-v1.js";
import { validatePublicAuditCaptureSessionBranchResultV1 } from "./public-audit-capture-session-facts-v1.js";

const hostname = "example.org";
const targetUrl = "https://example.org/privacy";
const analysisId = "123e4567-e89b-42d3-a456-426614174030";
const runId = "123e4567-e89b-42d3-a456-426614174031";
const internalRequestId = "123e4567-e89b-42d3-a456-426614174000";
const captureIdentity = { analysisId, runId, requestId: internalRequestId, hostname };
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
  requestId = internalRequestId,
): PublicAuditCaptureSessionSnapshotV1 {
  const image = [image1, image2, image3, image4, image5][snapshotIndex] as string;
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId,
    turnId,
    snapshotId: `123e4567-e89b-42d3-a456-4266141740${20 + snapshotIndex}`,
    phase,
    navigation: {
      status: "complete",
      causeCode: null,
      hostname,
      finalHostname: hostname,
      redirectChain: [],
      timeline: { events: snapshotIndex === 0 ? [{
        phaseAtStart: "before_consent",
        responsePhase: "before_consent",
        responseAtMs: 2,
        phaseAtCompletion: "before_consent",
        startedAtMs: 1,
        completedAtMs: 3,
        hostname,
        scheme: "https" as const,
        method: "GET",
        resourceType: "document",
        requestContentType: null,
        requestDeclaredContentLength: null,
        responseStatus: 200,
        responseContentType: "text/html",
        responseContentLength: 10,
        redirectedFromHostname: null,
        redirectToHostname: null,
        redirectToScheme: null,
        securityHeaders: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false },
        redirectFollowed: false,
        blockedByAudit: false,
        failed: false,
        requestCookieNames: ["session_secret_name"],
        responseCookieNames: ["tracking_secret_name"],
      }] : [], complete: true, causeCode: null },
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

function makeDriver(requestId = internalRequestId) {
  const snapshots = [
    makeSnapshot(1, "before_consent", 0, requestId),
    makeSnapshot(2, "accepted", 1, requestId),
    makeSnapshot(3, "accepted", 2, requestId),
    makeSnapshot(4, "after_withdrawal", 3, requestId),
    makeSnapshot(5, "after_withdrawal_reload", 4, requestId),
  ];
  let step = 0;
  const next = vi.fn(async () => snapshots[step++]!);
  const driver: PublicAuditCaptureSessionDriverV1 = {
    navigate: next,
    reject: vi.fn(async () => ({ status: "applied" as const, phase: "rejected" as const, causeCode: null })),
    accept: vi.fn(async () => ({ status: "applied" as const, phase: "accepted" as const, causeCode: null })),
    setRejectedPhase: vi.fn(async () => undefined),
    rejectedSnapshot: vi.fn(async () => makeSnapshot(2, "rejected", 1, requestId)),
    setAcceptedPhase: vi.fn(async () => undefined),
    acceptedSnapshot: vi.fn(async () => snapshots[1]!),
    reloadAfterAccept: vi.fn(async () => snapshots[2]!),
    withdraw: vi.fn(async () => ({ status: "applied" as const, causeCode: null })),
    setWithdrawnPhase: vi.fn(async () => undefined),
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
  it("stamps each retained checkpoint with the injected host clock", async () => {
    const observedAt = "2026-12-10T12:34:56.789Z";
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject", 300,
      () => Date.parse(observedAt),
    );

    await session.captureSnapshot(new AbortController().signal);
    const result = await session.finish();

    expect(result.deterministicFacts.phases[0]?.checkpoints).toEqual([{
      branch: "reject", checkpoint: "initial", status: "complete", observedAt, causeCode: null,
    }]);
  });

  it("maps accept, reload, withdrawal, and reload across the exact legacy snapshots", async () => {
    const { driver, snapshots } = makeDriver();
    const opener = vi.fn(async () => driver);
    let hostClock = Date.parse("2026-12-10T12:00:00.000Z");
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, opener, captureIdentity, "accept_withdraw", 300,
      () => hostClock += 1,
    );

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
    const finish = session.finish!;
    const result = await finish.call(session);
    await expect(finish.call(session)).resolves.toEqual(result);
    expect(result).toMatchObject({
      contractVersion: 1, analysisId, runId, requestId: internalRequestId,
      requestedHostname: hostname, branch: "accept_withdraw",
    });
    expect(result).not.toHaveProperty("hostname");
    expect(result.deterministicFacts).toMatchObject({
      contractVersion: 1, requestId: internalRequestId, requestedHostname: hostname, branch: "accept_withdraw", captureComplete: false,
    });
    expect(() => validatePublicAuditCaptureSessionBranchResultV1({ ...result, hostname }, captureIdentity))
      .toThrow("public_audit_capture_session_facts_invalid");
    expect(result.deterministicFacts.phases[0]).toMatchObject({
      phase: "before_consent", events: [{ branch: "accept_withdraw", hostname, scheme: "https", statusCode: 200, isMainDocument: true }],
    });
    expect(JSON.stringify(result)).not.toMatch(/session_secret_name|tracking_secret_name|text\/html/u);
    expect(driver.close).toHaveBeenCalledOnce();
    expect(opener).toHaveBeenCalledOnce();
    expect(opener).toHaveBeenCalledWith(hostname, targetUrl, expect.any(AbortSignal), "accept_withdraw", 300);
  });

  it("exports DNS facts once and projects them into the branch result", async () => {
    const { driver } = makeDriver();
    const dnsFacts = {
      protocolVersion: 1 as const,
      kind: "dns_facts" as const,
      analysisId,
      runId,
      requestId: internalRequestId,
      branch: "reject" as const,
      status: "incomplete" as const,
      causeCode: "dns_metadata_unavailable" as const,
      attemptsConsumed: 3,
      observations: [],
    };
    driver.closeAndReadDnsFacts = vi.fn(async () => dnsFacts);
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject",
    );
    await session.captureSnapshot(new AbortController().signal);

    const result = await session.finish();

    expect(driver.closeAndReadDnsFacts).toHaveBeenCalledOnce();
    expect(driver.close).not.toHaveBeenCalled();
    expect(result.dnsAttemptsConsumed).toBe(3);
  });

  it("maps a rejection and emits the rejected snapshot without reusing its prior image", async () => {
    const { driver } = makeDriver();
    let hostClock = Date.parse("2026-12-10T12:00:00.000Z");
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject", 300,
      () => hostClock += 1,
    );
    const before = await session.captureSnapshot(new AbortController().signal);
    const reject = command("reject", 1, bridgeSnapshotIds[0]!, "before_consent");
    await expect(session.apply(reject, new AbortController().signal)).resolves.toEqual({ status: "applied", causeCode: null });
    expect(driver.reject).toHaveBeenCalledWith((reject as Extract<PublicAuditCaptureBridgeSessionCommandV1, { kind: "reject" }>).selection, expect.objectContaining({ phase: "before_consent" }));
    expect(driver.setRejectedPhase).toHaveBeenCalledOnce();
    const rejected = await session.captureSnapshot(new AbortController().signal);
    expect(rejected).toMatchObject({ phase: "rejected", turnId: 2 });
    expect(rejected.png).not.toBe(before.png);
    expect(rejected.png.toString("base64")).toBe(image2);
    const result = await session.finish!.call(session);
    expect(result).toMatchObject({ requestedHostname: hostname, branch: "reject" });
    expect(result.deterministicFacts.captureComplete).toBe(false);
    expect(result.deterministicFacts.phases[0]?.phase).toBe("before_consent");
    expect(result.deterministicFacts.phases[1]?.phase).toBe("rejected");
  });

  it("returns quota-terminal facts only after closing the driver and preserves captured snapshots", async () => {
    const { driver } = makeDriver();
    let markCloseStarted!: () => void;
    let releaseClose!: () => void;
    const closeStarted = new Promise<void>((resolve) => { markCloseStarted = resolve; });
    const closeGate = new Promise<void>((resolve) => { releaseClose = resolve; });
    driver.close = vi.fn(async () => {
      markCloseStarted();
      await closeGate;
    });
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject",
    );
    await session.captureSnapshot(new AbortController().signal);

    let resultDelivered = false;
    const finish = session.finish("capture_budget_exceeded").then((result) => {
      resultDelivered = true;
      return result;
    });
    await closeStarted;
    expect(resultDelivered).toBe(false);
    releaseClose();

    const result = await finish;
    expect(result.deterministicFacts.captureCauseCode).toBe("capture_budget_exceeded");
    expect(result.deterministicFacts.phases[0]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "initial", status: "complete", observedAt: expect.any(String), causeCode: null },
    ]);
    expect(result.deterministicFacts.phases[0]?.events).toMatchObject([
      { branch: "reject", hostname, phaseAtStart: "before_consent", statusCode: 200 },
    ]);
    expect(result.deterministicFacts.phases[1]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "after_action", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded" },
    ]);
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("does not return quota-terminal facts when driver cleanup fails", async () => {
    const { driver } = makeDriver();
    driver.close = vi.fn(async () => { throw new Error("fixture_cleanup_failed"); });
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject",
    );
    await session.captureSnapshot(new AbortController().signal);

    await expect(session.finish("capture_budget_exceeded")).rejects.toThrow("fixture_cleanup_failed");
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("preserves real snapshots when proxy quota is reported after successful teardown", async () => {
    const { driver } = makeDriver();
    driver.close = vi.fn(async () => { throw new Error("public_audit_capture_bridge_budget_exceeded"); });
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(
      hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject",
    );
    await session.captureSnapshot(new AbortController().signal);

    const result = await session.finish();

    expect(result.deterministicFacts.captureCauseCode).toBe("capture_budget_exceeded");
    expect(result.deterministicFacts.phases[0]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "initial", status: "complete", observedAt: expect.any(String), causeCode: null },
    ]);
    expect(result.deterministicFacts.phases[0]?.events).toMatchObject([
      { branch: "reject", hostname, phaseAtStart: "before_consent", statusCode: 200 },
    ]);
    expect(result.deterministicFacts.phases[1]?.checkpoints).toEqual([
      { branch: "reject", checkpoint: "after_action", status: "incomplete", observedAt: null, causeCode: "capture_budget_exceeded" },
    ]);
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("rejects commands that do not match the retained phase and turn", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "accept_withdraw");
    await session.captureSnapshot(new AbortController().signal);
    await expect(session.apply(command("withdraw", 3, bridgeSnapshotIds[0]!, "accepted"), new AbortController().signal))
      .rejects.toThrow("public_audit_capture_bridge_session_correlation_invalid");
    expect(driver.withdraw).not.toHaveBeenCalled();
    await session.close();
  });

  it("rejects a changed bridge request ID after the first correlated command", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "accept_withdraw");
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
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject");
    await expect(session.captureSnapshot(new AbortController().signal)).rejects.toThrow("capture_budget_exceeded");
    expect(driver.close).not.toHaveBeenCalled();
    await session.close();
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("cleans the driver on abort and refuses later operations", async () => {
    const { driver } = makeDriver();
    const controller = new AbortController();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, controller.signal, async () => driver, captureIdentity, "accept_withdraw");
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

  it("discards capture facts when the session is closed without finish", async () => {
    const { driver } = makeDriver();
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject");
    await session.captureSnapshot(new AbortController().signal);
    await session.close();

    await expect(session.finish!.call(session)).rejects.toThrow("public_audit_capture_bridge_session_closed");
    expect(driver.close).toHaveBeenCalledOnce();
  });

  it("releases session state after a failed cleanup and keeps close idempotent", async () => {
    const { driver } = makeDriver();
    driver.close = vi.fn(async () => { throw new Error("cleanup failed"); });
    const session = await openPublicAuditCaptureBridgeSessionAdapterV1(hostname, targetUrl, new AbortController().signal, async () => driver, captureIdentity, "reject");
    await session.captureSnapshot(new AbortController().signal);

    await expect(session.close()).rejects.toThrow("cleanup failed");
    await expect(session.close()).rejects.toThrow("cleanup failed");
    await expect(session.captureSnapshot(new AbortController().signal))
      .rejects.toThrow("public_audit_capture_bridge_session_closed");
    expect(driver.close).toHaveBeenCalledOnce();
    expect(driver.navigate).toHaveBeenCalledOnce();
  });
});
