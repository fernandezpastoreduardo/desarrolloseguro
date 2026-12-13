import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2 } from "./public-audit-capture-accept-withdraw-branch-runtime-v2.js";
import type { PublicAuditCapturePlaywrightCdpSessionV2 } from "./public-audit-capture-playwright-cdp-adapter-v2.js";
import { createPublicAuditCaptureFactsRowBudgetV2 } from "./public-audit-capture-facts-row-budget-v2.js";
import type { PublicAuditCdpObservationSnapshotV2 } from "./public-audit-cdp-observation-v2.js";
import type { PublicAuditCaptureCheckpointResultV2 } from "./public-audit-capture-checkpoints-v2.js";

const ID = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  requestedHostname: "example.org",
};
const TARGET = "https://example.org/";

class Session implements PublicAuditCapturePlaywrightCdpSessionV2 {
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly commands: string[] = [];
  readonly detach = vi.fn(async () => { this.calls.push("detach"); });
  constructor(private readonly calls: string[], private readonly intent: () => "accept_all" | "withdraw") {}

  async send(method: string): Promise<unknown> {
    this.calls.push(`cdp:${method}`);
    this.commands.push(method);
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "frame" } } };
    if (method === "Accessibility.getFullAXTree") {
      const name = this.intent() === "accept_all" ? "Accept all cookies" : "Withdraw consent";
      return { nodes: [
        { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
        { nodeId: "2", role: { value: "button" }, name: { value: name } },
      ] };
    }
    return {};
  }

  on(event: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(event) ?? new Set();
    listeners.add(listener);
    this.listeners.set(event, listeners);
  }
  off(event: string, listener: (payload: unknown) => void): void { this.listeners.get(event)?.delete(listener); }
  emit(event: string, payload: unknown): void { for (const listener of this.listeners.get(event) ?? []) listener(payload); }
}

function makeLocator(overrides: Record<string, unknown> = {}) {
  return {
    all: async () => [], count: async () => 1, isVisible: async () => true, isEnabled: async () => true,
    boundingBox: async () => ({ x: 10, y: 10, width: 400, height: 200 }),
    getAttribute: async () => null, innerText: async () => "", locator: () => makeLocator(),
    getByRole: () => makeLocator(), evaluate: async () => ({ safe: true, markCount: 0 }),
    ...overrides,
  } as never;
}

function harness(overrides: { acceptDecision?: Record<string, unknown>; withdrawDecision?: Record<string, unknown> } = {}) {
  const calls: string[] = [];
  let promptIntent: "accept_all" | "withdraw" = "accept_all";
  let promptId = "";
  let requestSequence = 0;
  let currentUrl = "about:blank";
  const session = new Session(calls, () => promptIntent);
  const action = makeLocator({
    count: async () => 1,
    innerText: async () => promptIntent === "accept_all" ? "Accept all cookies" : "Withdraw consent",
    click: async () => {
      calls.push(`click:${promptIntent}`);
      if (promptIntent === "accept_all") promptIntent = "withdraw";
    },
  });
  const control = makeLocator({ all: async () => [action] });
  const consent = makeLocator({
    all: async () => [makeLocator()],
    getByRole: () => control,
  });
  const newCDPSession = vi.fn(async () => session);
  const page = {
    context: () => ({ newCDPSession }),
    url: () => currentUrl,
    viewportSize: () => ({ width: 1_000, height: 800 }),
    getByRole: (role: string) => role === "dialog" || role === "alertdialog" || role === "region"
      ? makeLocator({ all: async () => [consent] }) : action,
    locator: () => makeLocator(),
    screenshot: vi.fn(async () => Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1])),
    goto: vi.fn(async (url: string) => { currentUrl = url; navigate(url, "goto"); }),
    reload: vi.fn(async () => { navigate(currentUrl, "reload"); }),
    close: vi.fn(async () => { calls.push("page-close"); }),
  };
  const context = { close: vi.fn(async () => { calls.push("context-close"); }) };
  const composed: string[] = [];
  const published: string[] = [];
  const prompts: Array<{ intent: string; imageAvailable: boolean }> = [];
  const receiveDecision = vi.fn(async () => {
    const overridesForIntent = promptIntent === "accept_all" ? overrides.acceptDecision : overrides.withdrawDecision;
    return {
      promptId,
      bannerStatus: "confirmed",
      intent: promptIntent,
      certainty: "confirmed",
      controlRef: "c1",
      ...overridesForIntent,
    } as never;
  });
  const runtime = createPublicAuditCaptureAcceptWithdrawBranchRuntimeV2({
    page: page as never,
    context,
    identity: ID,
    targetUrl: TARGET,
    deadlineAt: 5_000,
    signal: new AbortController().signal,
    rowBudget: createPublicAuditCaptureFactsRowBudgetV2(ID.analysisId),
    reserve: vi.fn(),
    compose: vi.fn((_snapshot: PublicAuditCdpObservationSnapshotV2, attribution) => {
      const key = `${attribution.phase}/${attribution.checkpoint}`;
      composed.push(key);
      return checkpoint(attribution);
    }),
    publishCheckpoint: vi.fn(async (index) => { published.push(`checkpoint:${index}`); calls.push(`publish:${index}`); }),
    publishConsent: vi.fn(async (evidence) => {
      const prompt = evidence.prompt;
      promptId = prompt?.promptId ?? "";
      prompts.push({ intent: prompt?.requiredIntent ?? "none", imageAvailable: prompt?.imageAvailable ?? false });
      calls.push(`publish:consent:${prompt?.requiredIntent ?? "none"}`);
    }),
    receiveDecision,
    now: () => 100,
    nowDate: () => new Date("2026-12-12T00:00:00.000Z"),
  });
  return { runtime, calls, page, context, session, newCDPSession, composed, published, prompts, receiveDecision };

  function navigate(url: string, kind: "goto" | "reload"): void {
    calls.push(kind);
    if (url !== TARGET || !session.commands.includes("Network.enable")) throw new Error("navigation_order_invalid");
    requestSequence += 1;
    const requestId = `r${requestSequence}`;
    session.emit("Network.requestWillBeSent", {
      requestId, frameId: "frame", loaderId: `l${requestSequence}`, type: "Document",
      request: { url: TARGET, method: "GET" },
    });
    session.emit("Network.responseReceived", {
      requestId, type: "Document", frameId: "frame",
      response: {
        status: 200, url: TARGET, connectionId: requestSequence, securityState: "secure",
        securityDetails: { protocol: "TLS 1.3", sanList: ["example.org"] },
        headers: {
          "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff",
          "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'",
        },
      },
    });
    session.emit("Network.loadingFinished", { requestId });
  }
}

describe("public audit accept and withdraw branch runtime V2", () => {
  it("captures five ordered checkpoints with one page, CDP session, two actions and two reloads", async () => {
    const h = harness();

    await expect(h.runtime.runInitial()).resolves.toEqual({ consentAction: "applied", consentCauseCode: null });
    await expect(h.runtime.captureCheckpoint(3)).resolves.toEqual({});
    await expect(h.runtime.captureCheckpoint(4)).resolves.toEqual({ consentAction: "applied", consentCauseCode: null });
    await expect(h.runtime.captureCheckpoint(5)).resolves.toEqual({});
    await expect(h.runtime.captureCheckpoint(6)).resolves.toEqual({});
    await h.runtime.close();

    expect(h.published).toEqual(["checkpoint:2", "checkpoint:3", "checkpoint:4", "checkpoint:5", "checkpoint:6"]);
    expect(h.composed).toEqual([
      "before_consent/initial", "accepted/after_action", "accepted/after_reload",
      "after_withdrawal/after_action", "after_withdrawal/after_reload",
    ]);
    expect(h.page.goto).toHaveBeenCalledTimes(1);
    expect(h.page.reload).toHaveBeenCalledTimes(2);
    expect(h.calls.filter((call) => call.startsWith("click:"))).toEqual(["click:accept_all", "click:withdraw"]);
    expect(h.newCDPSession).toHaveBeenCalledTimes(1);
    expect(h.calls.filter((call) => call === "detach")).toHaveLength(1);
    expect(h.page.close).toHaveBeenCalledTimes(1);
    expect(h.context.close).toHaveBeenCalledTimes(1);
    expect(h.calls.indexOf("cdp:Network.enable")).toBeLessThan(h.calls.indexOf("goto"));
  });

  it("does not run dependent checkpoints after an unconfirmed acceptance", async () => {
    const h = harness({ acceptDecision: { certainty: "uncertain" } });

    await expect(h.runtime.runInitial()).resolves.toMatchObject({ consentAction: "not_applied" });
    await expect(h.runtime.captureCheckpoint(3)).rejects.toThrow("capture_protocol_failed");
    await expect(h.runtime.captureCheckpoint(4)).rejects.toThrow("capture_protocol_failed");
    expect(h.page.reload).not.toHaveBeenCalled();
    expect(h.calls.filter((call) => call.startsWith("click:"))).toHaveLength(0);
    expect(h.published).toEqual(["checkpoint:2"]);
    await h.runtime.close();
    await h.runtime.close();
    expect(h.session.detach).toHaveBeenCalledTimes(1);
    expect(h.page.close).toHaveBeenCalledTimes(1);
    expect(h.context.close).toHaveBeenCalledTimes(1);
  });

  it("stops after withdrawal is not confirmed and preserves the observed accepted reload", async () => {
    const h = harness({ withdrawDecision: { certainty: "uncertain" } });

    await h.runtime.runInitial();
    await h.runtime.captureCheckpoint(3);
    await expect(h.runtime.captureCheckpoint(4)).resolves.toMatchObject({ consentAction: "not_applied" });
    await expect(h.runtime.captureCheckpoint(5)).rejects.toThrow("capture_protocol_failed");
    expect(h.published).toEqual(["checkpoint:2", "checkpoint:3", "checkpoint:4"]);
    expect(h.page.reload).toHaveBeenCalledTimes(1);
    expect(h.calls.filter((call) => call.startsWith("click:"))).toEqual(["click:accept_all"]);
    await h.runtime.close();
  });
});

function checkpoint(attribution: { branch: string; phase: string; checkpoint: string }): PublicAuditCaptureCheckpointResultV2 {
  return { ...ID, contractVersion: 2, ...attribution } as unknown as PublicAuditCaptureCheckpointResultV2;
}
