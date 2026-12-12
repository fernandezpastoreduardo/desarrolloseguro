import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditCapturePlaywrightCdpAdapterV2,
  type PublicAuditCapturePlaywrightCdpSessionV2,
  type PublicAuditCapturePlaywrightPageV2,
} from "./public-audit-capture-playwright-cdp-adapter-v2.js";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";

const IDENTITY = {
  analysisId: "11111111-1111-4111-8111-111111111111",
  runId: "22222222-2222-4222-8222-222222222222",
  requestId: "33333333-3333-4333-8333-333333333333",
};
const INITIAL = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;

class FakeSession implements PublicAuditCapturePlaywrightCdpSessionV2 {
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly commands: string[] = [];
  beforeSend: ((method: string) => void) | null = null;
  readonly detach = vi.fn(async () => {});
  failCommand: string | null = null;
  readonly failedCommands = new Set<string>();

  async send(method: string): Promise<unknown> {
    this.commands.push(method);
    this.beforeSend?.(method);
    if (method === this.failCommand || this.failedCommands.has(method)) throw new Error("sensitive CDP failure at /secret/path");
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "raw-frame-id" } } };
    return {};
  }
  on(eventName: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.listeners.set(eventName, listeners);
  }
  off(eventName: string, listener: (payload: unknown) => void): void { this.listeners.get(eventName)?.delete(listener); }
  emit(eventName: string, payload: unknown): void { for (const listener of this.listeners.get(eventName) ?? []) listener(payload); }
}

function makeAdapter(
  session = new FakeSession(),
  signal = new AbortController().signal,
  createSession: () => Promise<PublicAuditCapturePlaywrightCdpSessionV2> = async () => session,
) {
  const newCDPSession = vi.fn(createSession);
  const page = { context: () => ({ newCDPSession }) } as unknown as PublicAuditCapturePlaywrightPageV2;
  const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDENTITY.analysisId);
  const reserves: number[] = [];
  const adapter = createPublicAuditCapturePlaywrightCdpAdapterV2({
    page, ...IDENTITY, requestedHostname: "example.com", branch: "reject", rowBudget,
    reserve: (byteLength) => reserves.push(byteLength), tlsVerificationEnabled: true,
    signal, now: () => new Date("2026-01-01T00:00:00.000Z"),
  });
  return { adapter, session, newCDPSession, rowBudget, reserves };
}

function request(requestId: string, url: string) {
  return { requestId, frameId: "raw-frame-id", loaderId: "raw-loader-id", type: "Document", request: { url, method: "GET" } };
}

function response(requestId: string) {
  return { requestId, type: "Document", frameId: "raw-frame-id", response: {
    status: 200, url: "https://example.com/private/path?secret=1", connectionId: 7,
    securityState: "secure", securityDetails: { protocol: "TLS 1.3", sanList: ["example.com"] },
    headers: { "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff" },
  } };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => { resolve = settle; });
  return { promise, resolve };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function holdNetworkEnableUntilDetach(session: FakeSession, disableGate?: Promise<void>) {
  const started = deferred<void>();
  const disableStarted = deferred<void>();
  let rejectEnable!: (error: Error) => void;
  const enable = new Promise<unknown>((_resolve, reject) => { rejectEnable = reject; });
  const originalSend = session.send.bind(session);
  session.send = async (method: string) => {
    if (method === "Network.enable") {
      session.commands.push(method);
      started.resolve(undefined);
      return enable;
    }
    if (method === "Network.disable" && disableGate) {
      disableStarted.resolve(undefined);
      await disableGate;
    }
    return originalSend(method);
  };
  session.detach.mockImplementation(async () => { rejectEnable(new Error("detached CDP session")); });
  return { started: started.promise, disableStarted: disableStarted.promise };
}

describe("public audit Playwright CDP adapter V2", () => {
  it("opens one attributed CDP observer window and returns sanitized snapshot only after disable and detach", async () => {
    const { adapter, session, newCDPSession, rowBudget, reserves } = makeAdapter();
    const window = await adapter.begin(INITIAL);
    session.emit("Network.requestWillBeSent", request("raw-request-id", "https://example.com/private?token=secret"));
    session.emit("Network.responseReceived", response("raw-request-id"));

    const snapshot = await window.snapshot();

    expect(newCDPSession).toHaveBeenCalledTimes(1);
    expect(snapshot).toMatchObject({
      ...IDENTITY, requestedHostname: "example.com", ...INITIAL,
      network: { coverage: { status: "complete" }, events: [{ hostname: "example.com", statusCode: 200 }] },
      navigationFacts: { coverage: [{ status: "complete" }] },
    });
    expect(Object.keys(snapshot)).not.toContain("session");
    expect(Object.keys(snapshot)).not.toContain("rowBudget");
    expect(Object.keys(snapshot)).not.toContain("reserve");
    expect(Object.keys(snapshot)).not.toContain("tlsVerificationEnabled");
    expect(Object.keys(snapshot)).not.toContain("now");
    expect(session.commands).toEqual(["Page.enable", "Page.getFrameTree", "Network.enable", "Network.disable", "Page.disable"]);
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(rowBudget.snapshot()).toMatchObject({ navigationEvents: 1, rows: { network: { reject: 1 }, tls: { reject: 1 } } });
    expect(reserves.length).toBeGreaterThan(0);
    expect(JSON.stringify(snapshot)).not.toMatch(/raw-request-id|raw-loader-id|raw-frame-id|private|secret|token/iu);
    await adapter.close();
  });

  it("requires exact branch attribution and only allows sequential one-shot windows", async () => {
    const { adapter, newCDPSession } = makeAdapter();
    await expect(adapter.begin({ ...INITIAL, branch: "accept_withdraw" })).rejects.toThrow("capture_protocol_failed");
    const window = await adapter.begin(INITIAL);
    await expect(adapter.begin(INITIAL)).rejects.toThrow("capture_protocol_failed");
    await window.close();
    await expect(window.snapshot()).rejects.toThrow("capture_protocol_failed");
    await expect(adapter.begin({ ...INITIAL, phase: "accepted" })).rejects.toThrow("capture_protocol_failed");
    expect(newCDPSession).toHaveBeenCalledTimes(1);
    await adapter.close();
  });

  it("rejects extra attribution keys before opening a CDP session", async () => {
    const { adapter, newCDPSession } = makeAdapter();
    await expect(adapter.begin({ ...INITIAL, secretCanary: "private-value" } as typeof INITIAL)).rejects.toThrow("capture_protocol_failed");
    expect(newCDPSession).not.toHaveBeenCalled();
    await adapter.close();
  });

  it("cancels a pending begin when adapter closes and detaches a late session", async () => {
    const pending = deferred<PublicAuditCapturePlaywrightCdpSessionV2>();
    const { adapter, newCDPSession, session } = makeAdapter(new FakeSession(), new AbortController().signal, () => pending.promise);
    const beginning = adapter.begin(INITIAL);
    await Promise.resolve();
    await expect(adapter.close()).rejects.toThrow("capture_cleanup_failed");
    await expect(beginning).rejects.toThrow("capture_protocol_failed");
    pending.resolve(session);
    await flushMicrotasks();
    expect(newCDPSession).toHaveBeenCalledTimes(1);
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(session.commands).toEqual([]);
  });

  it("aborts a pending session creation immediately and detaches its late session", async () => {
    const controller = new AbortController();
    const pending = deferred<PublicAuditCapturePlaywrightCdpSessionV2>();
    const { adapter, newCDPSession, session } = makeAdapter(new FakeSession(), controller.signal, () => pending.promise);
    const beginning = adapter.begin(INITIAL);
    await Promise.resolve();
    controller.abort();
    await expect(beginning).rejects.toThrow("capture_cancelled");
    pending.resolve(session);
    await flushMicrotasks();
    expect(newCDPSession).toHaveBeenCalledTimes(1);
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(session.commands).toEqual([]);
    await adapter.close();
  });

  it("closes during observer startup and never returns a late window", async () => {
    const session = new FakeSession();
    const releaseDisable = deferred<void>();
    const startup = holdNetworkEnableUntilDetach(session, releaseDisable.promise);
    const { adapter } = makeAdapter(session);
    const beginning = adapter.begin(INITIAL);
    await startup.started;

    let closeSettled = false;
    const closing = adapter.close().then(() => { closeSettled = true; }, () => { closeSettled = true; });
    await startup.disableStarted;
    await flushMicrotasks();
    expect(closeSettled).toBe(false);
    releaseDisable.resolve(undefined);
    await closing;

    await expect(beginning).rejects.toThrow("capture_protocol_failed");
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect([...session.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
  });

  it("reports cleanup failure when opening cancellation cannot remove a listener", async () => {
    const session = new FakeSession();
    const startup = holdNetworkEnableUntilDetach(session);
    session.off = () => { throw new Error("sensitive listener cleanup failure"); };
    const { adapter } = makeAdapter(session);
    const beginning = adapter.begin(INITIAL);
    await startup.started;

    await expect(adapter.close()).rejects.toThrow("capture_cleanup_failed");
    await expect(beginning).rejects.toThrow("capture_cleanup_failed");
    expect(session.detach).toHaveBeenCalledTimes(1);
  });

  it("aborts during observer startup and cleans the pending CDP session immediately", async () => {
    const controller = new AbortController();
    const session = new FakeSession();
    const startup = holdNetworkEnableUntilDetach(session);
    const { adapter } = makeAdapter(session, controller.signal);
    const beginning = adapter.begin(INITIAL);
    await startup.started;

    controller.abort();

    await expect(beginning).rejects.toThrow("capture_cancelled");
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect([...session.listeners.values()].every((listeners) => listeners.size === 0)).toBe(true);
    await adapter.close();
  });

  it("cleans a partially opened session and returns a stable code if observer startup fails", async () => {
    const session = new FakeSession();
    session.failCommand = "Network.enable";
    const { adapter } = makeAdapter(session);
    await expect(adapter.begin(INITIAL)).rejects.toThrow("capture_protocol_failed");
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(session.commands)).not.toContain("secret/path");
  });

  it("does not hide CDP cleanup failure during observer startup", async () => {
    const session = new FakeSession();
    session.failCommand = "Network.enable";
    session.failedCommands.add("Network.disable");
    const { adapter } = makeAdapter(session);
    await expect(adapter.begin(INITIAL)).rejects.toThrow("capture_cleanup_failed");
    expect(session.detach).toHaveBeenCalledTimes(1);
  });

  it("makes detach failure terminal and reports cleanup failure without returning snapshot", async () => {
    const session = new FakeSession();
    session.detach.mockRejectedValueOnce(new Error("secret /private/path"));
    const { adapter } = makeAdapter(session);
    const window = await adapter.begin(INITIAL);
    await expect(window.snapshot()).rejects.toThrow("capture_cleanup_failed");
    await expect(window.snapshot()).rejects.toThrow("capture_protocol_failed");
    await expect(adapter.close()).rejects.toThrow("capture_cleanup_failed");
  });

  it("aborts the active window, detaches once, and never returns a late snapshot", async () => {
    const controller = new AbortController();
    const { adapter, session, reserves } = makeAdapter(new FakeSession(), controller.signal);
    const window = await adapter.begin(INITIAL);
    session.emit("Network.requestWillBeSent", request("queued-after-abort", "https://example.com/"));
    const loadingFinished = [...(session.listeners.get("Network.loadingFinished") ?? [])][0];
    const loadingFailed = [...(session.listeners.get("Network.loadingFailed") ?? [])][0];
    let reservationsDuringAbortCleanup = 0;
    session.beforeSend = (method) => {
      if (method !== "Network.disable") return;
      const before = reserves.length;
      loadingFinished?.({ requestId: "queued-after-abort" });
      loadingFailed?.({ requestId: "queued-after-abort" });
      reservationsDuringAbortCleanup += reserves.length - before;
    };
    const reservesBeforeAbort = reserves.length;
    controller.abort();
    await expect(window.snapshot()).rejects.toThrow("capture_cancelled");
    expect(session.detach).toHaveBeenCalledTimes(1);
    expect(reservationsDuringAbortCleanup).toBe(0);
    const reservationsAfterAbort = reserves.length;
    loadingFinished?.({ requestId: "queued-after-abort" });
    loadingFailed?.({ requestId: "queued-after-abort" });
    expect(reserves).toHaveLength(reservationsAfterAbort);
    expect(reservesBeforeAbort).toBeGreaterThan(0);
    await adapter.close();
  });

  it("closes an observing window without constructing or returning a snapshot", async () => {
    const { adapter, session, reserves } = makeAdapter();
    const window = await adapter.begin(INITIAL);
    const reservesBeforeClose = reserves.length;

    await window.close();

    expect(reserves).toHaveLength(reservesBeforeClose);
    expect(session.detach).toHaveBeenCalledTimes(1);
    await expect(window.snapshot()).rejects.toThrow("capture_protocol_failed");
    await adapter.close();
  });

  it("reports cleanup failure instead of hiding it behind cancellation", async () => {
    const controller = new AbortController();
    const session = new FakeSession();
    session.detach.mockRejectedValueOnce(new Error("secret /private/path"));
    const { adapter } = makeAdapter(session, controller.signal);
    const window = await adapter.begin(INITIAL);
    controller.abort();
    await expect(window.snapshot()).rejects.toThrow("capture_cleanup_failed");
    await expect(adapter.close()).rejects.toThrow("capture_cleanup_failed");
  });

  it("rejects insecure TLS configuration and a mismatched row budget", async () => {
    const { adapter } = makeAdapter();
    await adapter.close();
    const session = new FakeSession();
    const page = { context: () => ({ newCDPSession: async () => session }) } as unknown as PublicAuditCapturePlaywrightPageV2;
    expect(() => createPublicAuditCapturePlaywrightCdpAdapterV2({
      page, ...IDENTITY, requestedHostname: "example.com", branch: "reject",
      rowBudget: createPublicAuditCaptureFactsRowBudgetV2("44444444-4444-4444-8444-444444444444"),
      reserve: () => {}, tlsVerificationEnabled: true, signal: new AbortController().signal,
    })).toThrow("configuration_invalid");
    expect(() => createPublicAuditCapturePlaywrightCdpAdapterV2({
      page, ...IDENTITY, requestedHostname: "example.com", branch: "reject",
      rowBudget: createPublicAuditCaptureFactsRowBudgetV2(IDENTITY.analysisId),
      reserve: () => {}, tlsVerificationEnabled: false, signal: new AbortController().signal,
    })).toThrow("configuration_invalid");
  });
});
