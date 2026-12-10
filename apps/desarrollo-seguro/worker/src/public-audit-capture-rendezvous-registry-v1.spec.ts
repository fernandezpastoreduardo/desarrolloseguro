import { afterEach, describe, expect, it, vi } from "vitest";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";

const analysisId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const hostname = "sample.example.net";

afterEach(() => vi.useRealTimers());

describe("PublicAuditCaptureRendezvousRegistryV1", () => {
  it("registers one immutable active rendezvous and rejects a concurrent request", () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());

    expect(registration?.getContext()).toMatchObject({
      analysisId,
      hostname,
      genericRequestId: requestId,
      state: "active",
      genericRequestComplete: false,
    });
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).toBeNull();
  });

  it("rejects non-canonical identities, hostnames, expired deadlines, and aborted requests", () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    expect(registry.register(makeInput({ analysisId: "not-a-uuid" }))).toBeNull();
    expect(registry.register(makeInput({ hostname: "SAMPLE.EXAMPLE.NET" }))).toBeNull();
    expect(registry.register(makeInput({ deadlineAt: Date.now() }))).toBeNull();
    const controller = new AbortController();
    controller.abort();
    expect(registry.register(makeInput({ signal: controller.signal }))).toBeNull();
  });

  it("accepts a bridge only for the registered analysis and hostname", () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    registry.register(makeInput());

    expect(registry.acceptBridge("cccccccc-cccc-4ccc-8ccc-cccccccccccc", hostname)).toBeNull();
    expect(registry.acceptBridge(analysisId, "other.example.net")).toBeNull();
    expect(registry.acceptBridge(analysisId, hostname)).not.toBeNull();
  });

  it("checks exact active identity without reserving the bridge connection", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());

    expect(registry.isActivePublicAudit(analysisId, hostname)).toBe(true);
    expect(registry.isActivePublicAudit(analysisId, "other.example.net")).toBe(false);
    expect(registry.acceptBridge(analysisId, hostname)).not.toBeNull();
    expect(registry.isActivePublicAudit(analysisId, hostname)).toBe(true);
    await registry.abort(analysisId, requestId);
    expect(registry.isActivePublicAudit(analysisId, hostname)).toBe(false);
    await registration?.abort();
  });

  it("keeps sequential scenario connections open until explicit bridge terminality", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());
    expect(registration).not.toBeNull();
    registration?.markGenericTerminal();
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).toBeNull();

    const rejectScenario = registry.acceptBridge(analysisId, hostname);
    expect(rejectScenario?.getContext().state).toBe("bridge_active");
    expect(registry.acceptBridge(analysisId, hostname)).toBeNull();
    expect(await registry.markBridgeTerminal(analysisId, requestId)).toBe(false);
    await rejectScenario?.complete();
    expect(rejectScenario?.getContext().state).toBe("active");

    const acceptWithdrawScenario = registry.acceptBridge(analysisId, hostname);
    expect(acceptWithdrawScenario).not.toBeNull();
    await acceptWithdrawScenario?.complete();
    expect(acceptWithdrawScenario?.getContext().state).toBe("active");
    expect(await registry.markBridgeTerminal(analysisId, requestId)).toBe(true);
    expect(acceptWithdrawScenario?.getContext().state).toBe("bridge_complete");
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).not.toBeNull();
  });

  it("retains the rendezvous after bridge completion until the generic request is terminal", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());
    const bridge = registry.acceptBridge(analysisId, hostname);
    await bridge?.complete();

    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).toBeNull();
    expect(await registry.markBridgeTerminal(analysisId, requestId)).toBe(true);
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).toBeNull();
    expect(registration?.markGenericTerminal()).toBeUndefined();
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).not.toBeNull();
  });

  it("runs bridge cleanup once when completing the session", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    registry.register(makeInput());
    const bridge = registry.acceptBridge(analysisId, hostname);
    const cleanup = vi.fn().mockResolvedValue(undefined);
    bridge?.setCleanup(cleanup);

    await bridge?.complete();
    await bridge?.complete();

    expect(cleanup).toHaveBeenCalledOnce();
  });

  it("abort cancels the bridge and waits for active cleanup before releasing the slot", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());
    const bridge = registry.acceptBridge(analysisId, hostname);
    let finishCleanup!: () => void;
    const cleanup = vi.fn(() => new Promise<void>((resolve) => { finishCleanup = resolve; }));
    bridge?.setCleanup(cleanup);
    const abort = registration?.abort();

    expect(bridge?.signal.aborted).toBe(true);
    expect(cleanup).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(cleanup).toHaveBeenCalledOnce();
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).toBeNull();

    finishCleanup();
    await abort;
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).not.toBeNull();
  });

  it("rejects cleanup registration after abort before bridge setup completed", async () => {
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput());
    const bridge = registry.acceptBridge(analysisId, hostname);
    const cleanup = vi.fn();

    await registration?.abort();

    expect(bridge?.signal.aborted).toBe(true);
    expect(() => bridge?.setCleanup(cleanup)).toThrow("public_audit_bridge_cleanup_invalid");
    expect(cleanup).not.toHaveBeenCalled();
  });

  it("expires at the deadline, aborts the context, and releases the active slot", async () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-10T12:00:00.000Z");
    vi.setSystemTime(now);
    const registry = new PublicAuditCaptureRendezvousRegistryV1();
    const registration = registry.register(makeInput({ deadlineAt: Date.now() + 100 }));
    expect(registration).not.toBeNull();

    await vi.advanceTimersByTimeAsync(100);

    expect(registration?.getContext().state).toBe("expired");
    expect(registration?.getContext().signal.aborted).toBe(true);
    expect(registry.register(makeInput({ analysisId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" }))).not.toBeNull();
  });
});

function makeInput(overrides: Partial<{
  analysisId: string;
  hostname: string;
  genericRequestId: string;
  signal: AbortSignal;
  deadlineAt: number;
}> = {}) {
  return {
    analysisId,
    hostname,
    genericRequestId: requestId,
    signal: new AbortController().signal,
    deadlineAt: Date.now() + 10_000,
    ...overrides,
  };
}
