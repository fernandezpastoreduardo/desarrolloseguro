import { afterEach, describe, expect, it, vi } from "vitest";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import {
  discoverVendorControls,
  MAX_PROVIDER_CONTEXTS,
  runVendorControlCheck,
  type PrivacyVendorControlRuntime,
} from "./privacy-vendor-controls-observer.js";
import type { ConsentControl, VendorToggle } from "./privacy-consent-controls.js";

const controls: ConsentControl[] = [
  { index: 0, label: "Aceptar cookies", kind: "accept", parentId: "cmp", safeToClick: true },
  { index: 1, label: "Configurar cookies", kind: "manage", parentId: "cmp", safeToClick: true },
  { index: 2, label: "Guardar preferencias", kind: "save", parentId: "cmp", safeToClick: true },
];

const vendorToggle: VendorToggle = {
  provider: "Google Analytics",
  indices: [4],
  count: 1,
  enabled: true,
  declaredLegitimateInterest: false,
};

const consent = vi.hoisted(() => ({
  inspectConsentControls: vi.fn(),
  inspectVendorToggles: vi.fn(),
  findConsentControl: vi.fn(),
  clickConsentControl: vi.fn(),
  turnVendorTogglesOff: vi.fn(),
  areVendorTogglesOff: vi.fn(),
}));

vi.mock("./privacy-consent-controls.js", () => consent);

afterEach(() => {
  vi.clearAllMocks();
});

describe("vendor controls browser observer", () => {
  it("keeps consent-free and aborted discovery non-applicable or unknown without opening a context", async () => {
    const browser = fakeBrowser();
    const runtime = fakeRuntime();

    await expect(discoverVendorControls({
      browser: browser.value,
      targetUrl: "https://example.test/",
      consentPromptDetected: false,
      gate: makeGate(),
      ledger: makeLedger(),
      signal: new AbortController().signal,
      runtime,
    })).resolves.toEqual({ status: "not_applicable", visibleCount: 0, candidates: [] });

    const aborted = new AbortController();
    aborted.abort();
    await expect(discoverVendorControls({
      browser: browser.value,
      targetUrl: "https://example.test/",
      consentPromptDetected: true,
      gate: makeGate(),
      ledger: makeLedger(),
      signal: aborted.signal,
      runtime,
    })).resolves.toEqual({ status: "unknown", visibleCount: 0, candidates: [] });
    expect(browser.newContext).not.toHaveBeenCalled();
  });

  it("discovers known providers once in catalog order and caps candidates", async () => {
    const browser = fakeBrowser();
    const orderedProviders = [...new Set(PRIVACY_KNOWLEDGE_RULES.map(({ provider }) => provider))];
    const toggles = Array.from({ length: PRIVACY_BROWSER_BUDGET.individualProviders + 1 }, (_, index) => ({
      ...vendorToggle,
      provider: `Provider ${index}`,
    }));
    consent.inspectConsentControls.mockResolvedValue(controls);
    consent.findConsentControl.mockImplementation((items: ConsentControl[], kind: ConsentControl["kind"]) =>
      items.find((item) => item.kind === kind) ?? null);
    consent.clickConsentControl.mockResolvedValue(true);
    consent.inspectVendorToggles.mockResolvedValue({
      visibleCount: toggles.length,
      unmatchedCount: 0,
      toggles,
    });

    const result = await discoverVendorControls({
      browser: browser.value,
      targetUrl: "https://example.test/path?x=1",
      consentPromptDetected: true,
      gate: makeGate(),
      ledger: makeLedger(),
      signal: new AbortController().signal,
      runtime: fakeRuntime(),
    });

    expect(consent.inspectVendorToggles).toHaveBeenCalledWith(expect.anything(), orderedProviders);
    expect(result.status).toBe("partial");
    expect(result.visibleCount).toBe(toggles.length);
    expect(result.candidates).toHaveLength(PRIVACY_BROWSER_BUDGET.individualProviders);
    expect(result.candidates[0]?.provider).toBe("Provider 0");
    expect(browser.newContext).toHaveBeenCalledOnce();
    expect(browser.contexts[0]?.page.setDefaultTimeout).toHaveBeenCalledWith(5_000);
    expect(browser.contexts[0]?.page.setDefaultNavigationTimeout).toHaveBeenCalledWith(15_000);
    expect(consent.clickConsentControl).toHaveBeenCalledWith(browser.contexts[0]?.page, controls[1]);
    expect(browser.contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("disables a provider, saves through the write gate, reloads, and records only cookie names and hosts", async () => {
    const browser = fakeBrowser();
    const gate = makeGate();
    const armWrite = vi.spyOn(gate, "armPreferenceWrite");
    const flowHosts = new Set(["example.test", "before.example"]);
    const requestLedger = makeLedger();
    consent.inspectConsentControls.mockResolvedValue(controls);
    consent.findConsentControl.mockImplementation((items: ConsentControl[], kind: ConsentControl["kind"]) =>
      items.find((item) => item.kind === kind) ?? null);
    consent.clickConsentControl.mockResolvedValue(true);
    consent.inspectVendorToggles
      .mockResolvedValueOnce({ visibleCount: 1, unmatchedCount: 0, toggles: [vendorToggle] })
      .mockResolvedValueOnce({ visibleCount: 1, unmatchedCount: 0, toggles: [{ ...vendorToggle, enabled: false }] });
    consent.turnVendorTogglesOff.mockImplementation(async (_page: unknown, _toggle: unknown, beforeToggle?: () => void) => {
      beforeToggle?.();
      flowHosts.add("after-disable.example");
      return { disabled: true, actions: 1 };
    });
    consent.areVendorTogglesOff.mockResolvedValue(true);
    const runtime: PrivacyVendorControlRuntime = {
      installRequestGate: vi.fn(async () => flowHosts),
      captureCookies: vi.fn()
        .mockResolvedValueOnce({ complete: true, items: [{ name: "session", domain: ".example.test", secure: true, httpOnly: true }] })
        .mockResolvedValueOnce({ complete: true, items: [
          { name: "session", domain: ".example.test", secure: true, httpOnly: true },
          { name: "new_pref", domain: ".example.test", secure: false, httpOnly: false },
        ] }),
      safeHostname: (url) => new URL(url).hostname,
    };
    const result = await runVendorControlCheck({
      browser: browser.value,
      targetUrl: "https://example.test/",
      candidate: vendorToggle,
      gate,
      ledger: requestLedger,
      signal: new AbortController().signal,
      runtime,
    });
    const contextPage = browser.contexts[0]!.page;

    expect(result).toEqual({
      provider: "Google Analytics",
      status: "evaluated",
      declaredLegitimateInterest: false,
      toggleCount: 1,
      actionsToDisable: 2,
      disabled: true,
      persistedDisabled: true,
      signalHostsAfterDisable: ["after-disable.example"],
      completedHostsAfterDisable: ["tracker.example"],
      cookiesAfterDisable: [{ name: "new_pref", domain: ".example.test" }],
    });
    expect(browser.newContext).toHaveBeenCalledWith({
      acceptDownloads: false,
      colorScheme: "light",
      javaScriptEnabled: true,
      locale: "es-ES",
      serviceWorkers: "block",
      timezoneId: "Europe/Madrid",
      viewport: { width: 1365, height: 768 },
    });
    expect(contextPage.goto).toHaveBeenCalledWith("https://example.test/", { waitUntil: "domcontentloaded" });
    expect(contextPage.reload).toHaveBeenCalledWith({ waitUntil: "domcontentloaded" });
    expect(contextPage.setDefaultTimeout).toHaveBeenCalledWith(5_000);
    expect(contextPage.setDefaultNavigationTimeout).toHaveBeenCalledWith(15_000);
    expect(consent.clickConsentControl).toHaveBeenCalledWith(contextPage, controls[0]);
    expect(consent.clickConsentControl).toHaveBeenCalledWith(contextPage, controls[2]);
    expect(armWrite).toHaveBeenCalledTimes(3);
    expect(consent.turnVendorTogglesOff).toHaveBeenCalledOnce();
    expect(runtime.captureCookies).toHaveBeenCalledTimes(2);
    expect(browser.contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("returns unknown without disabling when the baseline cookie inventory is incomplete", async () => {
    const browser = fakeBrowser();
    consent.inspectConsentControls.mockResolvedValue(controls);
    consent.findConsentControl.mockImplementation((items: ConsentControl[], kind: ConsentControl["kind"]) =>
      items.find((item) => item.kind === kind) ?? null);
    consent.clickConsentControl.mockResolvedValue(true);
    consent.inspectVendorToggles.mockResolvedValue({ visibleCount: 1, unmatchedCount: 0, toggles: [vendorToggle] });
    const runtime = fakeRuntime();
    runtime.captureCookies = vi.fn(async () => ({ complete: false, items: [] }));

    const result = await runVendorControlCheck({
      browser: browser.value,
      targetUrl: "https://example.test/",
      candidate: vendorToggle,
      gate: makeGate(),
      ledger: makeLedger(),
      signal: new AbortController().signal,
      runtime,
    });

    expect(result.status).toBe("unknown");
    expect(result.disabled).toBeNull();
    expect(consent.turnVendorTogglesOff).not.toHaveBeenCalled();
    expect(runtime.captureCookies).toHaveBeenCalledOnce();
    expect(browser.contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("keeps an unknown result and evidence when the provider toggle is enabled after reload", async () => {
    const setup = preparePostDisableCheck({ persistedDisabled: false });

    const result = await runVendorControlCheck({
      browser: setup.browser.value,
      targetUrl: "https://example.test/",
      candidate: vendorToggle,
      gate: setup.gate,
      ledger: makeLedger(),
      signal: new AbortController().signal,
      runtime: setup.runtime,
    });

    expect(result).toEqual({
      provider: "Google Analytics",
      status: "unknown",
      declaredLegitimateInterest: false,
      toggleCount: 1,
      actionsToDisable: 2,
      disabled: true,
      persistedDisabled: false,
      signalHostsAfterDisable: ["after-disable.example"],
      completedHostsAfterDisable: ["tracker.example"],
      cookiesAfterDisable: [{ name: "new_pref", domain: ".example.test" }],
    });
    expect(setup.runtime.captureCookies).toHaveBeenCalledTimes(2);
    expect(setup.browser.contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("keeps post-reload evidence but returns unknown when the cookie inventory is incomplete", async () => {
    const setup = preparePostDisableCheck({ postReloadCookiesComplete: false });

    const result = await runVendorControlCheck({
      browser: setup.browser.value,
      targetUrl: "https://example.test/",
      candidate: vendorToggle,
      gate: setup.gate,
      ledger: makeLedger(),
      signal: new AbortController().signal,
      runtime: setup.runtime,
    });

    expect(result).toEqual({
      provider: "Google Analytics",
      status: "unknown",
      declaredLegitimateInterest: false,
      toggleCount: 1,
      actionsToDisable: 2,
      disabled: true,
      persistedDisabled: true,
      signalHostsAfterDisable: ["after-disable.example"],
      completedHostsAfterDisable: ["tracker.example"],
      cookiesAfterDisable: [{ name: "new_pref", domain: ".example.test" }],
    });
    expect(setup.runtime.captureCookies).toHaveBeenCalledTimes(2);
    expect(setup.browser.contexts[0]?.close).toHaveBeenCalledOnce();
  });

  it("does not create a browser context when the provider check is aborted or over budget", async () => {
    const browser = fakeBrowser();
    const aborted = new AbortController();
    aborted.abort();
    const runtime = fakeRuntime();
    const check = (signal: AbortSignal, gate: PrivacyBrowserRequestGate) => runVendorControlCheck({
      browser: browser.value,
      targetUrl: "https://example.test/",
      candidate: vendorToggle,
      gate,
      ledger: makeLedger(),
      signal,
      runtime,
    });

    expect((await check(aborted.signal, makeGate())).status).toBe("unknown");
    const overBudget = makeGate(1);
    overBudget.inspect("https://example.test/", "GET");
    overBudget.inspect("https://example.test/", "GET");
    expect((await check(new AbortController().signal, overBudget)).status).toBe("unknown");
    expect(browser.newContext).not.toHaveBeenCalled();
  });

  it("reserves contexts for the other privacy flows when processing providers sequentially", () => {
    expect(MAX_PROVIDER_CONTEXTS).toBe(Math.min(
      PRIVACY_BROWSER_BUDGET.individualProviders,
      PRIVACY_BROWSER_BUDGET.contexts - 4,
    ));
    expect(MAX_PROVIDER_CONTEXTS).toBeLessThanOrEqual(PRIVACY_BROWSER_BUDGET.individualProviders);
  });
});

function makeGate(maxRequests = 100): PrivacyBrowserRequestGate {
  return new PrivacyBrowserRequestGate({
    requestedHostname: "example.test",
    isThirdPartyHost: (requested, observed) => requested !== observed,
    maxRequests,
  });
}

function makeLedger() {
  return {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set<string>(),
    signalHosts: new Set<string>(),
    overflow: false,
  };
}

function fakeRuntime(): PrivacyVendorControlRuntime {
  return {
    installRequestGate: vi.fn(async () => new Set(["example.test"])),
    captureCookies: vi.fn(async () => ({ complete: true, items: [] })),
    safeHostname: (url) => new URL(url).hostname,
  };
}

function preparePostDisableCheck(options: { persistedDisabled?: boolean; postReloadCookiesComplete?: boolean }) {
  const browser = fakeBrowser();
  const gate = makeGate();
  const flowHosts = new Set(["example.test", "before.example"]);
  consent.inspectConsentControls.mockResolvedValue(controls);
  consent.findConsentControl.mockImplementation((items: ConsentControl[], kind: ConsentControl["kind"]) =>
    items.find((item) => item.kind === kind) ?? null);
  consent.clickConsentControl.mockResolvedValue(true);
  consent.inspectVendorToggles
    .mockResolvedValueOnce({ visibleCount: 1, unmatchedCount: 0, toggles: [vendorToggle] })
    .mockResolvedValueOnce({ visibleCount: 1, unmatchedCount: 0, toggles: [{ ...vendorToggle, enabled: false }] });
  consent.turnVendorTogglesOff.mockImplementation(async (_page: unknown, _toggle: unknown, beforeToggle?: () => void) => {
    beforeToggle?.();
    flowHosts.add("after-disable.example");
    return { disabled: true, actions: 1 };
  });
  consent.areVendorTogglesOff.mockResolvedValue(options.persistedDisabled ?? true);
  const runtime: PrivacyVendorControlRuntime = {
    installRequestGate: vi.fn(async () => flowHosts),
    captureCookies: vi.fn()
      .mockResolvedValueOnce({ complete: true, items: [{ name: "session", domain: ".example.test", secure: true, httpOnly: true }] })
      .mockResolvedValueOnce({ complete: options.postReloadCookiesComplete ?? true, items: [
        { name: "session", domain: ".example.test", secure: true, httpOnly: true },
        { name: "new_pref", domain: ".example.test", secure: false, httpOnly: false },
      ] }),
    safeHostname: (url) => new URL(url).hostname,
  };
  return { browser, gate, runtime };
}

function fakeBrowser() {
  const pages: ReturnType<typeof createFakePage>[] = [];
  const contexts: Array<{ page: ReturnType<typeof createFakePage>; newPage: ReturnType<typeof vi.fn>; close: ReturnType<typeof vi.fn> }> = [];
  let requestFinishedHandler: ((request: { url(): string }) => void) | undefined;
  const newContext = vi.fn(async () => {
    const page = createFakePage(
      (handler) => { requestFinishedHandler = handler; },
      () => requestFinishedHandler?.({ url: () => "https://tracker.example/pixel" }),
    );
    const context = {
      page,
      newPage: vi.fn(async () => page),
      close: vi.fn(async () => undefined),
    };
    pages.push(page);
    contexts.push(context);
    return context;
  });
  return {
    value: { newContext } as never,
    newContext,
    pages,
    contexts,
  };
}

function createFakePage(
  onRequestFinished: (handler: (request: { url(): string }) => void) => void,
  onReload: () => void,
) {
  return {
    setDefaultTimeout: vi.fn(),
    setDefaultNavigationTimeout: vi.fn(),
    goto: vi.fn(async () => undefined),
    waitForTimeout: vi.fn(async () => undefined),
    reload: vi.fn(async () => onReload()),
    on: vi.fn((event: string, handler: (request: { url(): string }) => void) => {
      if (event === "requestfinished") onRequestFinished(handler);
    }),
  };
}
