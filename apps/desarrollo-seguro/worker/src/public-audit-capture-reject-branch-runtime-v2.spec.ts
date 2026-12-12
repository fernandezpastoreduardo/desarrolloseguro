import { describe, expect, it, vi } from "vitest";
import { createPublicAuditCaptureRejectBranchRuntimeV2 } from "./public-audit-capture-reject-branch-runtime-v2.js";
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
  constructor(private readonly calls: string[]) {}
  async send(method: string): Promise<unknown> {
    this.calls.push("cdp:" + method);
    this.commands.push(method);
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "frame" } } };
    if (method === "Accessibility.getFullAXTree") return { nodes: [
      { nodeId: "1", role: { value: "dialog" }, name: { value: "Cookie consent" }, childIds: ["2"] },
      { nodeId: "2", role: { value: "button" }, name: { value: "Reject all" } },
    ] };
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

function locator(overrides: Record<string, unknown> = {}) {
  return {
    all: async () => [], count: async () => 0, isVisible: async () => true, isEnabled: async () => true,
    boundingBox: async () => ({ x: 10, y: 10, width: 400, height: 200 }),
    getAttribute: async () => null, innerText: async () => "Reject all", locator: () => locator(),
    getByRole: () => locator(), evaluate: async () => ({ safe: true, markCount: 0 }),
    click: async () => {}, ...overrides,
  } as never;
}

function harness(evidenceAvailable = true, decisionOverride: Record<string, unknown> = {}, signal = new AbortController().signal, clock = () => 100) {
  const calls: string[] = [];
  const session = new Session(calls);
  const action = locator({ count: async () => 1, innerText: async () => "Reject all", click: async () => { calls.push("click"); } });
  const control = locator({ count: async () => 1, all: async () => [action] });
  const consent = locator({
    count: async () => 1, all: async () => [locator()],
    locator: () => locator({ count: async () => 0 }),
    getByRole: () => evidenceAvailable ? control : locator(),
  });
  const newCDPSession = vi.fn(async () => session);
  const page = {
    context: () => ({ newCDPSession }),
    url: () => "about:blank",
    viewportSize: () => ({ width: 1_000, height: 800 }),
    getByRole: (role: string) => role === "dialog" || role === "region" ? locator({ count: async () => 1, all: async () => [consent] }) : action,
    locator: () => locator({ count: async () => 0 }),
    screenshot: vi.fn(async () => Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1])),
    goto: vi.fn(async (url: string) => {
      calls.push("goto");
      if (url !== TARGET || !session.commands.includes("Network.enable")) throw new Error("navigation_order_invalid");
      session.emit("Network.requestWillBeSent", { requestId: "r1", frameId: "frame", loaderId: "l1", type: "Document", request: { url: TARGET, method: "GET" } });
      session.emit("Network.responseReceived", { requestId: "r1", type: "Document", frameId: "frame", response: {
        status: 200, url: TARGET, connectionId: 1, securityState: "secure",
        securityDetails: { protocol: "TLS 1.3", sanList: ["example.org"] },
        headers: { "strict-transport-security": "max-age=31536000", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'self'" },
      } });
      session.emit("Network.loadingFinished", { requestId: "r1" });
      return { status: () => 200 };
    }),
    close: vi.fn(async () => { calls.push("page-close"); }),
  };
  const context = { close: vi.fn(async () => { calls.push("context-close"); }) };
  const initial = { ...ID, contractVersion: 2, branch: "reject", phase: "before_consent", checkpoint: "initial" } as unknown as PublicAuditCaptureCheckpointResultV2;
  const after = { ...ID, contractVersion: 2, branch: "reject", phase: "rejected", checkpoint: "after_action" } as unknown as PublicAuditCaptureCheckpointResultV2;
  const compose = vi.fn((_snapshot: PublicAuditCdpObservationSnapshotV2, attribution: { checkpoint: string }) => {
    calls.push("compose:" + attribution.checkpoint);
    return attribution.checkpoint === "initial" ? initial : after;
  });
  const published: string[] = [];
  let promptId = "";
  const consentPrompts: Array<{ imageAvailable: boolean; controls: readonly unknown[] }> = [];
  const receiveDecision = vi.fn(async () => ({
    promptId,
    bannerStatus: (decisionOverride.bannerStatus as "confirmed" | "not_found" | "ambiguous" | undefined) ?? (evidenceAvailable ? "confirmed" : "not_found"),
    intent: (decisionOverride.intent as "reject_all" | "reject_optional" | "accept_all" | "withdraw" | "none" | undefined) ?? (evidenceAvailable ? "reject_all" : "none"),
    certainty: (decisionOverride.certainty as "confirmed" | "uncertain" | undefined) ?? (evidenceAvailable ? "confirmed" : "uncertain"),
    controlRef: (decisionOverride.controlRef as string | null | undefined) ?? (evidenceAvailable ? "c1" : null),
  }));
  const runtime = createPublicAuditCaptureRejectBranchRuntimeV2({
    page: page as never, context, identity: ID, targetUrl: TARGET, deadlineAt: 5_000,
    signal, rowBudget: createPublicAuditCaptureFactsRowBudgetV2(ID.analysisId),
    reserve: vi.fn(), compose,
    publishCheckpoint: vi.fn(async (index) => { published.push("checkpoint:" + index); calls.push("publish:" + index); }),
    publishConsent: vi.fn(async (evidence) => {
      published.push("consent"); calls.push("publish:consent");
      promptId = evidence.prompt?.promptId ?? ("prompt" in evidence ? evidence.prompt.promptId : "");
      if (evidence.prompt) consentPrompts.push({ imageAvailable: evidence.prompt.imageAvailable, controls: evidence.prompt.controls });
    }),
    receiveDecision,
    now: clock, nowDate: () => new Date("2026-12-12T00:00:00.000Z"),
  });
  return { runtime, page, context, session, calls, published, newCDPSession, compose, after, consentPrompts, receiveDecision };
}

describe("public audit reject branch runtime V2", () => {
  it("uses one Page/context/CDP session and withholds after facts until checkpoint 1 is requested", async () => {
    const h = harness();
    expect(await h.runtime.runInitial()).toEqual({ consentAction: "applied", consentCauseCode: null });
    expect(h.published).toEqual(["checkpoint:0", "consent"]);
    expect(h.newCDPSession).toHaveBeenCalledTimes(1);
    expect(h.page.goto).toHaveBeenCalledTimes(1);
    expect(h.calls.indexOf("cdp:Network.enable")).toBeLessThan(h.calls.indexOf("goto"));
    expect(h.calls.indexOf("click")).toBeGreaterThan(h.calls.lastIndexOf("cdp:Network.enable"));
    expect(h.compose).toHaveBeenCalledTimes(1);
    await expect(h.runtime.captureCheckpoint(1)).resolves.toBe(h.after);
    expect(h.compose).toHaveBeenCalledTimes(2);
    expect(h.calls.indexOf("detach")).toBeLessThan(h.calls.indexOf("compose:after_action"));
    expect(h.published).toContain("checkpoint:1");
    await h.runtime.close();
    expect(h.session.detach).toHaveBeenCalledTimes(1);
    expect(h.page.close).toHaveBeenCalledTimes(1);
    expect(h.context.close).toHaveBeenCalledTimes(1);
  });

  it("fails closed when evidence is unavailable and cannot fabricate checkpoint 1", async () => {
    const h = harness(false);
    expect(await h.runtime.runInitial()).toMatchObject({ consentAction: "not_applied" });
    expect(h.consentPrompts).toEqual([{ imageAvailable: false, controls: [] }]);
    expect(h.receiveDecision).toHaveBeenCalledTimes(1);
    await expect(h.runtime.captureCheckpoint(1)).rejects.toThrow("capture_protocol_failed");
    expect(h.compose).toHaveBeenCalledTimes(1);
    expect(h.calls).not.toContain("click");
    await h.runtime.close();
  });

  it("rejects a second checkpoint 1 request", async () => {
    const h = harness();
    await h.runtime.runInitial();
    await h.runtime.captureCheckpoint(1);
    await expect(h.runtime.captureCheckpoint(1)).rejects.toThrow("capture_protocol_failed");
    await h.runtime.close();
  });

  it.each([
    ["unconfirmed model decision", { certainty: "uncertain" }],
    ["wrong consent intent", { intent: "accept_all" }],
    ["unknown local control reference", { controlRef: "c99" }],
    ["ambiguous banner", { bannerStatus: "ambiguous" }],
  ])("does not click or publish after facts for %s", async (_label, decision) => {
    const h = harness(true, decision);
    expect(await h.runtime.runInitial()).toMatchObject({ consentAction: "not_applied" });
    await expect(h.runtime.captureCheckpoint(1)).rejects.toThrow("capture_protocol_failed");
    expect(h.calls).not.toContain("click");
    expect(h.compose).toHaveBeenCalledTimes(1);
    expect(h.published).toEqual(["checkpoint:0", "consent"]);
    await h.runtime.close();
  });

  it("cleans up without navigating when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const h = harness(true, {}, controller.signal);
    await expect(h.runtime.runInitial()).rejects.toThrow("capture_cancelled");
    expect(h.page.goto).not.toHaveBeenCalled();
    expect(h.calls).not.toContain("click");
    await h.runtime.close();
    expect(h.session.detach).not.toHaveBeenCalled();
    expect(h.page.close).toHaveBeenCalledTimes(1);
    expect(h.context.close).toHaveBeenCalledTimes(1);
  });

  it("times out before navigation when the deadline has elapsed", async () => {
    const h = harness(true, {}, new AbortController().signal, () => 6_000);
    await expect(h.runtime.runInitial()).rejects.toThrow("capture_timeout");
    expect(h.page.goto).not.toHaveBeenCalled();
    await h.runtime.close();
  });
});
