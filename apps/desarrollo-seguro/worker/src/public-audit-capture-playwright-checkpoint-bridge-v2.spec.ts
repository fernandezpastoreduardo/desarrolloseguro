import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCapturePlaywrightCheckpointBridgeV2 } from "./public-audit-capture-playwright-checkpoint-bridge-v2.js";
import type {
  PublicAuditCapturePlaywrightPageV2,
  PublicAuditCapturePlaywrightCdpSessionV2,
} from "./public-audit-capture-playwright-cdp-adapter-v2.js";
import { createPublicAuditCaptureBudgetLedgerV2 } from "./public-audit-capture-budget-ledger-v2.js";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";

const IDENTITY = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};
const INITIAL = { branch: "reject", phase: "before_consent", checkpoint: "initial" } as const;
const TARGET_URL = "https://example.org/private?token=never-export";
const OBSERVED_AT = "2026-12-12T00:00:00.000Z";

class FakeSession implements PublicAuditCapturePlaywrightCdpSessionV2 {
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly commands: string[] = [];
  readonly failedCommands = new Set<string>();
  readonly detach = vi.fn(async () => { this.calls.push("cdp:detach"); });

  constructor(private readonly calls: string[]) {}

  async send(method: string): Promise<unknown> {
    this.commands.push(method);
    this.calls.push(`cdp:${method}`);
    if (this.failedCommands.has(method)) throw new Error("raw https://example.org/private?token=secret");
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "raw-frame-id" } } };
    return {};
  }

  on(eventName: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.listeners.set(eventName, listeners);
  }

  off(eventName: string, listener: (payload: unknown) => void): void {
    this.listeners.get(eventName)?.delete(listener);
  }

  emit(eventName: string, payload: unknown): void {
    for (const listener of this.listeners.get(eventName) ?? []) listener(payload);
  }
}

function makeHarness(options: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const session = new FakeSession(calls);
  const now = vi.fn(() => 100);
  const ledger = createPublicAuditCaptureBudgetLedgerV2(IDENTITY.analysisId);
  const reserve = vi.fn((byteLength: number) => { ledger.reserve(byteLength); });
  const allocate = vi.fn(<T>(factory: () => T): T => { calls.push("allocate"); return factory(); });
  const rowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDENTITY.analysisId);
  let responseStatus = 404;
  let pendingNavigation: Promise<{ status(): number }> | undefined;
  let resolveNavigation: ((value: { status(): number }) => void) | undefined;
  const newCDPSession = vi.fn(async () => session);
  const page = {
    context: () => ({ newCDPSession }),
    url: vi.fn(() => "about:blank"),
    goto: vi.fn(async (url: string, gotoOptions: { waitUntil: string; timeout: number }) => {
      calls.push("page:goto");
      if (!session.commands.includes("Network.enable")) throw new Error("cdp_not_started");
      if (url !== TARGET_URL || gotoOptions.waitUntil !== "domcontentloaded") throw new Error("navigation_contract_invalid");
      emitDocumentResponse(session, responseStatus);
      return pendingNavigation ? await pendingNavigation : { status: () => responseStatus };
    }),
    close: vi.fn(async () => {
      calls.push("page:close");
      resolveNavigation?.({ status: () => responseStatus });
    }),
  };
  const signal = options.signal instanceof AbortSignal ? options.signal : new AbortController().signal;
  const config = {
    ...IDENTITY,
    page: page as unknown as PublicAuditCapturePlaywrightPageV2 & {
      url(): string;
      goto(url: string, options: { waitUntil: "domcontentloaded"; timeout: number }): Promise<{ status(): number } | null>;
      close(): Promise<void>;
    },
    targetUrl: TARGET_URL,
    branch: "reject",
    deadlineAt: 5_000,
    signal,
    rowBudget,
    reserve,
    allocate,
    now,
    nowDate: () => new Date(OBSERVED_AT),
    ...options,
  };
  const bridge = createPublicAuditCapturePlaywrightCheckpointBridgeV2(config as never);
  return {
    bridge, page, session, calls, ledger, rowBudget, reserve, allocate, now, config, newCDPSession,
    setResponseStatus(status: number) { responseStatus = status; },
    setPendingNavigation(promise: Promise<{ status(): number }>, resolve: (value: { status(): number }) => void) {
      pendingNavigation = promise;
      resolveNavigation = resolve;
    },
  };
}

function emitDocumentResponse(session: FakeSession, status: number): void {
  session.emit("Network.requestWillBeSent", {
    requestId: "raw-request-id", frameId: "raw-frame-id", loaderId: "raw-loader-id", type: "Document",
    request: { url: TARGET_URL, method: "GET" },
  });
  session.emit("Network.responseReceived", {
    requestId: "raw-request-id", type: "Document", frameId: "raw-frame-id",
    response: {
      status, url: TARGET_URL, connectionId: 7, securityState: "secure",
      securityDetails: { protocol: "TLS 1.3", sanList: ["example.org"] },
      headers: {
        "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff",
        "x-frame-options": "DENY", "referrer-policy": "no-referrer",
        "content-security-policy": "default-src 'self'",
      },
    },
  });
}

function dnsFacts(overrides: Record<string, unknown> = {}) {
  return {
    branch: "reject", phase: "before_consent", checkpoint: "initial",
    coverage: { status: "complete", causeCode: null },
    facts: [{ sequence: 1, hostname: "example.org", status: "resolved", aRecordCount: 1,
      aaaaRecordCount: 1, addressClass: "all_public", authorization: "authorized" }],
    aaaaObserved: true,
    ...overrides,
  };
}

describe("public audit Playwright checkpoint bridge V2", () => {
  it.each([404, 500])("composes the initial checkpoint through Producer V2 for HTTP %i", async (status) => {
    const harness = makeHarness();
    harness.setResponseStatus(status);
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    });
    const checkpoint = harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts());

    expect(harness.calls.indexOf("page:goto")).toBeGreaterThan(harness.calls.indexOf("cdp:Network.enable"));
    expect(harness.calls.indexOf("cdp:Network.disable")).toBeGreaterThan(harness.calls.indexOf("page:goto"));
    expect(harness.page.goto).toHaveBeenCalledWith(TARGET_URL, {
      waitUntil: "domcontentloaded", timeout: 4_900,
    });
    expect(checkpoint).toMatchObject({
      ...IDENTITY, contractVersion: 2, ...INITIAL,
      deterministic: {
        checkpoint: { status: "complete" },
        events: [{ statusCode: status, outcome: "completed" }],
      },
      navigation: { events: [{ kind: "requested_document", statusCode: status }] },
    });
    expect(JSON.stringify(checkpoint)).not.toMatch(/never-export|token|raw-request-id|raw-frame-id|raw-loader-id/iu);
    await harness.bridge.close(new AbortController().signal);
    expect(harness.page.close).toHaveBeenCalledTimes(1);
  });

  it("rejects extra keys, wrong attribution, and duplicate capture before a second CDP window", async () => {
    const harness = makeHarness();
    await expect(harness.bridge.captureCheckpoint({ ...INITIAL, secret: "private" } as typeof INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    })).rejects.toThrow("capture_protocol_failed");
    await expect(harness.bridge.captureCheckpoint({ ...INITIAL, phase: "accepted" } as unknown as typeof INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    })).rejects.toThrow("capture_protocol_failed");
    expect(harness.newCDPSession).not.toHaveBeenCalled();
    await harness.bridge.close(new AbortController().signal);
  });

  it("rejects malformed or mismatched factory inputs before CDP", async () => {
    expect(() => makeHarness({ targetUrl: "https://other.example/" }))
      .toThrow("capture_protocol_failed");
    expect(() => makeHarness({ unexpected: "secret" })).toThrow("capture_protocol_failed");
    const wrongRowBudget = createPublicAuditCaptureFactsRowBudgetV2(IDENTITY.runId);
    expect(() => makeHarness({ rowBudget: wrongRowBudget })).toThrow("capture_protocol_failed");
  });

  it("rejects mismatched context reserve and identity or DNS attribution", async () => {
    const mismatch = makeHarness();
    await expect(mismatch.bridge.captureCheckpoint(INITIAL, {
      signal: mismatch.config.signal as AbortSignal, reserve: vi.fn(),
    })).rejects.toThrow("capture_protocol_failed");
    expect(mismatch.newCDPSession).not.toHaveBeenCalled();
    await mismatch.bridge.close(new AbortController().signal);

    const harness = makeHarness();
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    });
    expect(() => harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts({ phase: "accepted" })))
      .toThrow("capture_protocol_failed");
    await harness.bridge.close(new AbortController().signal);
  });

  it("preserves partial DNS as an incomplete checkpoint with its concrete cause", async () => {
    const harness = makeHarness();
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    });
    const checkpoint = harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts({
      coverage: { status: "incomplete", causeCode: "dns_metadata_unavailable" }, facts: [], aaaaObserved: false,
    })) as PublicAuditCaptureCheckpointResultV2;
    expect(checkpoint.deterministic.checkpoint).toMatchObject({
      status: "incomplete", sourceCauses: { dns: "dns_metadata_unavailable" },
    });
    await harness.bridge.close(new AbortController().signal);
  });

  it("fails closed if the shared signal aborts after observation but before composition", async () => {
    const controller = new AbortController();
    const harness = makeHarness({ signal: controller.signal });
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: controller.signal, reserve: harness.reserve,
    });
    const allocationsBeforeComposition = harness.allocate.mock.calls.length;
    controller.abort();

    expect(() => harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts()))
      .toThrow("capture_cancelled");
    expect(harness.allocate).toHaveBeenCalledTimes(allocationsBeforeComposition);
    await harness.bridge.close(new AbortController().signal);
  });

  it("fails closed if the shared deadline expires after observation but before composition", async () => {
    const harness = makeHarness();
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    });
    const allocationsBeforeComposition = harness.allocate.mock.calls.length;
    harness.now.mockReturnValue(5_000);

    expect(() => harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts()))
      .toThrow("capture_timeout");
    expect(harness.allocate).toHaveBeenCalledTimes(allocationsBeforeComposition);
    await harness.bridge.close(new AbortController().signal);
  });

  it("does not start CDP when cancelled or expired and closes the Page once", async () => {
    const controller = new AbortController();
    controller.abort();
    const cancelled = makeHarness({ signal: controller.signal });
    await expect(cancelled.bridge.captureCheckpoint(INITIAL, {
      signal: controller.signal, reserve: cancelled.reserve,
    })).rejects.toThrow("capture_cancelled");
    expect(cancelled.newCDPSession).not.toHaveBeenCalled();
    await cancelled.bridge.close(new AbortController().signal);
    expect(cancelled.page.close).toHaveBeenCalledTimes(1);

    const expired = makeHarness({ deadlineAt: 99 });
    await expect(expired.bridge.captureCheckpoint(INITIAL, {
      signal: expired.config.signal as AbortSignal, reserve: expired.reserve,
    })).rejects.toThrow("capture_timeout");
    expect(expired.newCDPSession).not.toHaveBeenCalled();
    await expired.bridge.close(new AbortController().signal);
    expect(expired.page.close).toHaveBeenCalledTimes(1);
  });

  it("closes the Page and waits for navigation to settle when cancelled during goto", async () => {
    const controller = new AbortController();
    const harness = makeHarness({ signal: controller.signal });
    let settleNavigation!: (value: { status(): number }) => void;
    const pending = new Promise<{ status(): number }>((resolve) => { settleNavigation = resolve; });
    harness.setPendingNavigation(pending, settleNavigation);
    const capture = harness.bridge.captureCheckpoint(INITIAL, {
      signal: controller.signal, reserve: harness.reserve,
    });
    await vi.waitFor(() => expect(harness.page.goto).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(capture).rejects.toThrow("capture_cancelled");
    expect(harness.page.close).toHaveBeenCalledTimes(1);
    expect(harness.calls).toContain("cdp:Network.disable");
    expect(harness.calls).toContain("cdp:Page.disable");
    expect(harness.allocate).not.toHaveBeenCalled();
    await harness.bridge.close(new AbortController().signal);
  });

  it("snapshots observable navigation failure and never exports the original error", async () => {
    const harness = makeHarness();
    vi.mocked(harness.page.goto).mockImplementationOnce(async () => {
      harness.calls.push("page:goto");
      emitDocumentResponse(harness.session, 503);
      throw new Error("raw https://example.org/private?token=never-export");
    });
    const observation = await harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    });
    const checkpoint = harness.bridge.composeCheckpoint(INITIAL, observation, dnsFacts({
      coverage: { status: "incomplete", causeCode: "dns_metadata_unavailable" }, facts: [], aaaaObserved: false,
    })) as PublicAuditCaptureCheckpointResultV2;
    expect(checkpoint).toMatchObject({ deterministic: { events: [{ statusCode: 503 }] } });
    expect(checkpoint.deterministic.checkpoint.status).toBe("incomplete");
    expect(JSON.stringify(checkpoint)).not.toContain("never-export");
    await harness.bridge.close(new AbortController().signal);
  });

  it("closes CDP and Page when observation cleanup fails without exposing its error", async () => {
    const harness = makeHarness();
    harness.session.failedCommands.add("Network.disable");
    await expect(harness.bridge.captureCheckpoint(INITIAL, {
      signal: harness.config.signal as AbortSignal, reserve: harness.reserve,
    })).rejects.toThrow("capture_cleanup_failed");
    expect(harness.page.close).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(harness.calls)).not.toContain("secret");
    await expect(harness.bridge.close(new AbortController().signal)).rejects.toThrow("capture_cleanup_failed");
  });
});
