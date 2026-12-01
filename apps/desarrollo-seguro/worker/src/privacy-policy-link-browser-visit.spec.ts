import { beforeEach, describe, expect, it, vi } from "vitest";

const adapters = vi.hoisted(() => ({
  capturePolicyLinkStateSnapshot: vi.fn(),
  installRequestGate: vi.fn(),
  verifyFirstEntryPolicyDocument: vi.fn(),
}));

vi.mock("./privacy-browser-state-snapshot.js", () => ({
  capturePolicyLinkStateSnapshot: adapters.capturePolicyLinkStateSnapshot,
}));
vi.mock("./privacy-browser-request-recorder.js", () => ({
  installRequestGate: adapters.installRequestGate,
}));
vi.mock("./privacy-first-entry-policy-link.js", () => ({
  verifyFirstEntryPolicyDocument: adapters.verifyFirstEntryPolicyDocument,
}));

import { runPolicyLinkVisit } from "./privacy-policy-link-browser-visit.js";

const link = { hostname: "example.test", path: "/privacy", kind: "privacy" as const };

beforeEach(() => {
  vi.resetAllMocks();
  adapters.installRequestGate.mockResolvedValue(new Set());
  adapters.verifyFirstEntryPolicyDocument.mockResolvedValue("accessible");
  adapters.capturePolicyLinkStateSnapshot.mockResolvedValue({
    capturedAtMs: 1,
    cookies: [],
    storageKeys: [],
    cookieReadComplete: true,
    storageReadComplete: true,
  });
});

describe("policy-link browser visit", () => {
  it("returns not-applicable without opening a browser context when no link was observed", async () => {
    const browser = { newContext: vi.fn() };
    const result = await runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(null) },
      gate(false),
      ledger(),
    );

    expect(result).toMatchObject({ status: "not_applicable", link: null, documentAccess: "not_checked" });
    expect(browser.newContext).not.toHaveBeenCalled();
  });

  it("returns unknown without opening a context when canceled or over budget", async () => {
    const browser = { newContext: vi.fn() };
    const canceled = new AbortController();
    canceled.abort();
    await expect(runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(link) },
      gate(false),
      ledger(),
      canceled.signal,
    )).resolves.toMatchObject({ status: "unknown", link });
    await expect(runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(link) },
      gate(true),
      ledger(),
    )).resolves.toMatchObject({ status: "unknown", link });
    expect(browser.newContext).not.toHaveBeenCalled();
  });

  it("captures before and after navigation and closes the isolated context", async () => {
    const page = { on: vi.fn(), setDefaultTimeout: vi.fn(), setDefaultNavigationTimeout: vi.fn(), waitForTimeout: vi.fn() };
    const context = { newPage: vi.fn(async () => page), close: vi.fn(async () => undefined) };
    const browser = { newContext: vi.fn(async () => context) };
    const snapshots = [
      { capturedAtMs: 2, cookies: [], storageKeys: [], cookieReadComplete: true, storageReadComplete: true },
      { capturedAtMs: 8, cookies: [{ name: "anon", domain: "example.test", secure: true, httpOnly: true }], storageKeys: [], cookieReadComplete: true, storageReadComplete: true },
    ];
    adapters.capturePolicyLinkStateSnapshot.mockImplementation(async () => snapshots.shift());

    const result = await runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(link) },
      gate(false),
      ledger(),
    );

    expect(result).toMatchObject({
      status: "evaluated",
      link,
      documentAccess: "accessible",
      navigationStartedAtMs: expect.any(Number),
      beforeNavigation: { cookies: [], cookieReadComplete: true },
      afterNavigation: { cookies: [{ name: "anon" }], cookieReadComplete: true },
    });
    expect(adapters.capturePolicyLinkStateSnapshot).toHaveBeenCalledTimes(2);
    expect(adapters.verifyFirstEntryPolicyDocument).toHaveBeenCalledWith(page, link);
    expect(page.setDefaultTimeout).toHaveBeenCalledWith(5_000);
    expect(page.setDefaultNavigationTimeout).toHaveBeenCalledWith(15_000);
    expect(context.close).toHaveBeenCalledOnce();
  });

  it("keeps incomplete reads unknown and still closes the context", async () => {
    const page = { on: vi.fn(), setDefaultTimeout: vi.fn(), setDefaultNavigationTimeout: vi.fn(), waitForTimeout: vi.fn() };
    const context = { newPage: vi.fn(async () => page), close: vi.fn(async () => undefined) };
    const browser = { newContext: vi.fn(async () => context) };
    adapters.capturePolicyLinkStateSnapshot
      .mockResolvedValueOnce({ capturedAtMs: 2, cookies: [], storageKeys: [], cookieReadComplete: false, storageReadComplete: true })
      .mockResolvedValueOnce({ capturedAtMs: 8, cookies: [], storageKeys: [], cookieReadComplete: true, storageReadComplete: true });

    const result = await runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(link) },
      gate(false),
      ledger(),
    );

    expect(result.status).toBe("unknown");
    expect(result.beforeNavigation?.cookieReadComplete).toBe(false);
    expect(context.close).toHaveBeenCalledOnce();
  });

  it("returns bounded unknown evidence and closes when an in-context operation throws", async () => {
    const page = { on: vi.fn(), setDefaultTimeout: vi.fn(), setDefaultNavigationTimeout: vi.fn(), waitForTimeout: vi.fn() };
    const context = { newPage: vi.fn(async () => page), close: vi.fn(async () => undefined) };
    const browser = { newContext: vi.fn(async () => context) };
    adapters.capturePolicyLinkStateSnapshot.mockRejectedValue(new Error("private cookie value"));

    const result = await runPolicyLinkVisit(
      browser as never,
      { firstEntryPolicyLinks: discovery(link) },
      gate(false),
      ledger(),
    );

    expect(result).toMatchObject({ status: "unknown", link, documentAccess: "unknown", beforeNavigation: null });
    expect(JSON.stringify(result)).not.toContain("private cookie value");
    expect(context.close).toHaveBeenCalledOnce();
  });
});

function discovery(selected: typeof link | null) {
  return {
    status: "evaluated" as const,
    consentComponentDetected: false,
    consentComponentLink: null,
    consentComponentDocumentAccess: "not_checked" as const,
    informationNoticeLink: selected,
    informationNoticeDocumentAccess: "not_checked" as const,
    footerLink: null,
    footerLinkDocumentAccess: "not_checked" as const,
  };
}

function gate(overBudget: boolean) {
  return { hasExceededBudget: vi.fn(() => overBudget) } as never;
}

function ledger() {
  return {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set<string>(),
    signalHosts: new Set<string>(),
    overflow: false,
  };
}
