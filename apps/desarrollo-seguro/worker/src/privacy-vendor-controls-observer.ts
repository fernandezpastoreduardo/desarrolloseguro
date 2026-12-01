import type { Browser, BrowserContext } from "playwright";
import { PRIVACY_BROWSER_BUDGET } from "@desarrolloseguro/core";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import {
  areVendorTogglesOff,
  clickConsentControl,
  findConsentControl,
  inspectConsentControls,
  inspectVendorToggles,
  turnVendorTogglesOff,
  type VendorToggle,
} from "./privacy-consent-controls.js";
import type { PrivacyVendorControlDiscovery } from "./privacy-observation-result-policy.js";

const NAVIGATION_TIMEOUT_MS = 15_000;
const CONSENT_SETTLE_MS = 1_000;
const ACTION_TIMEOUT_MS = 5_000;
const MAX_RECORDED_NAMES = 200;
const MAX_RECORDED_HOSTS = 200;
export const MAX_PROVIDER_CONTEXTS = Math.min(
  PRIVACY_BROWSER_BUDGET.individualProviders,
  PRIVACY_BROWSER_BUDGET.contexts - 4,
);

export type PrivacyVendorControlCheck = {
  provider: string;
  status: "evaluated" | "unknown";
  declaredLegitimateInterest: boolean | null;
  toggleCount: number;
  actionsToDisable: number | null;
  disabled: boolean | null;
  persistedDisabled: boolean | null;
  signalHostsAfterDisable: string[];
  completedHostsAfterDisable: string[];
  cookiesAfterDisable: Array<{ name: string; domain: string }>;
};

export type PrivacyVendorControlRequestLedger = {
  requestCount: number;
  blockedRequestCount: number;
  thirdPartyRequestHosts: Set<string>;
  signalHosts: Set<string>;
  overflow: boolean;
};

export type PrivacyVendorCookieSnapshot = {
  items: Array<{ name: string; domain: string; secure: boolean; httpOnly: boolean }>;
  complete: boolean;
};

export type PrivacyVendorControlRuntime = {
  installRequestGate: (
    context: BrowserContext,
    gate: PrivacyBrowserRequestGate,
    ledger: PrivacyVendorControlRequestLedger,
  ) => Promise<Set<string>>;
  captureCookies: (context: BrowserContext) => Promise<PrivacyVendorCookieSnapshot>;
  safeHostname: (url: string) => string | null;
};

type DiscoveryOptions = {
  browser: Browser;
  targetUrl: string;
  consentPromptDetected: boolean | null;
  gate: PrivacyBrowserRequestGate;
  ledger: PrivacyVendorControlRequestLedger;
  signal: AbortSignal;
  runtime: PrivacyVendorControlRuntime;
};

type CheckOptions = {
  browser: Browser;
  targetUrl: string;
  candidate: VendorToggle;
  gate: PrivacyBrowserRequestGate;
  ledger: PrivacyVendorControlRequestLedger;
  signal: AbortSignal;
  runtime: PrivacyVendorControlRuntime;
};

/** Discovers consent-provider toggles in a fresh browser context. */
export async function discoverVendorControls({
  browser,
  targetUrl,
  consentPromptDetected,
  gate,
  ledger,
  signal,
  runtime,
}: DiscoveryOptions): Promise<PrivacyVendorControlDiscovery> {
  if (consentPromptDetected === false) return { status: "not_applicable", visibleCount: 0, candidates: [] };
  if (consentPromptDetected !== true || signal.aborted || gate.hasExceededBudget()) {
    return { status: "unknown", visibleCount: 0, candidates: [] };
  }
  const context = await browser.newContext({
    acceptDownloads: false,
    colorScheme: "light",
    javaScriptEnabled: true,
    locale: "es-ES",
    serviceWorkers: "block",
    timezoneId: "Europe/Madrid",
    viewport: { width: 1365, height: 768 },
  });
  try {
    await runtime.installRequestGate(context, gate, ledger);
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(CONSENT_SETTLE_MS);
      let controls = await inspectConsentControls(page);
      const manage = findConsentControl(controls, "manage");
      const openedSettings = manage ? await clickConsentControl(page, manage) : false;
      if (openedSettings) {
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        controls = await inspectConsentControls(page);
      }
      const providers = [...new Set(PRIVACY_KNOWLEDGE_RULES.map(({ provider }) => provider))];
      const inspection = await inspectVendorToggles(page, providers);
      if (inspection.visibleCount === 0) return { status: "unknown", visibleCount: 0, candidates: [] };
      const capped = inspection.toggles.slice(0, PRIVACY_BROWSER_BUDGET.individualProviders);
      const status = !openedSettings && inspection.visibleCount === 0
        ? "unknown"
        : inspection.unmatchedCount > 0 || capped.length !== inspection.toggles.length
          ? "partial"
          : "complete";
      return { status, visibleCount: inspection.visibleCount, candidates: capped };
    } catch {
      return { status: "unknown", visibleCount: 0, candidates: [] };
    }
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Disables one discovered provider toggle and verifies it after reload. */
export async function runVendorControlCheck({
  browser,
  targetUrl,
  candidate,
  gate,
  ledger,
  signal,
  runtime,
}: CheckOptions): Promise<PrivacyVendorControlCheck> {
  const unknown: PrivacyVendorControlCheck = {
    provider: candidate.provider,
    status: "unknown",
    declaredLegitimateInterest: candidate.declaredLegitimateInterest,
    toggleCount: candidate.count,
    actionsToDisable: null,
    disabled: null,
    persistedDisabled: null,
    signalHostsAfterDisable: [],
    completedHostsAfterDisable: [],
    cookiesAfterDisable: [],
  };
  if (signal.aborted || gate.hasExceededBudget()) return unknown;
  const context = await browser.newContext({
    acceptDownloads: false,
    colorScheme: "light",
    javaScriptEnabled: true,
    locale: "es-ES",
    serviceWorkers: "block",
    timezoneId: "Europe/Madrid",
    viewport: { width: 1365, height: 768 },
  });
  let flowHosts: Set<string>;
  const completedHosts = new Set<string>();
  try {
    flowHosts = await runtime.installRequestGate(context, gate, ledger);
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    page.on("requestfinished", (request) => {
      const requestHostname = runtime.safeHostname(request.url());
      if (requestHostname) completedHosts.add(requestHostname);
    });
    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(CONSENT_SETTLE_MS);
      let controls = await inspectConsentControls(page);
      const accept = findConsentControl(controls, "accept");
      if (accept) {
        gate.armPreferenceWrite();
        if (!await clickConsentControl(page, accept)) return unknown;
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        controls = await inspectConsentControls(page);
      }
      let toggles = await inspectVendorToggles(page, [candidate.provider]);
      if (toggles.toggles.length === 0) {
        const manage = findConsentControl(controls, "manage");
        if (!manage || !await clickConsentControl(page, manage)) return unknown;
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        controls = await inspectConsentControls(page);
        toggles = await inspectVendorToggles(page, [candidate.provider]);
      }
      const toggle = toggles.toggles.find(({ provider }) => provider === candidate.provider);
      if (!toggle || toggles.unmatchedCount > 0) return unknown;
      const baselineCookies = await runtime.captureCookies(context);
      if (!baselineCookies.complete) return unknown;
      const baselineCookieKeys = new Set(baselineCookies.items.map(({ name, domain }) => `${name}\u0000${domain}`));
      const baselineSignalHosts = new Set(flowHosts);
      const baselineCompletedHosts = new Set(completedHosts);
      const disabled = await turnVendorTogglesOff(page, toggle, () => gate.armPreferenceWrite());
      if (!disabled.disabled) return { ...unknown, actionsToDisable: disabled.actions, disabled: false };
      const save = findConsentControl(await inspectConsentControls(page), "save");
      if (save) {
        gate.armPreferenceWrite();
        if (!await clickConsentControl(page, save)) return { ...unknown, actionsToDisable: disabled.actions, disabled: false };
      }
      await page.waitForTimeout(CONSENT_SETTLE_MS);
      try {
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        const afterReloadControls = await inspectConsentControls(page);
        const manageAfterReload = findConsentControl(afterReloadControls, "manage");
        if (manageAfterReload && await clickConsentControl(page, manageAfterReload)) {
          await page.waitForTimeout(CONSENT_SETTLE_MS);
        }
        const persistedCandidate = (await inspectVendorToggles(page, [candidate.provider])).toggles
          .find(({ provider }) => provider === candidate.provider);
        const persistedDisabled = persistedCandidate ? await areVendorTogglesOff(page, persistedCandidate) : null;
        const cookies = await runtime.captureCookies(context);
        if (!cookies.complete || persistedDisabled !== true) {
          return {
            ...unknown,
            actionsToDisable: disabled.actions + Number(Boolean(save)),
            disabled: true,
            persistedDisabled,
            signalHostsAfterDisable: [...flowHosts].filter((item) => !baselineSignalHosts.has(item)).slice(0, MAX_RECORDED_HOSTS),
            completedHostsAfterDisable: [...completedHosts].filter((item) => !baselineCompletedHosts.has(item)).slice(0, MAX_RECORDED_HOSTS),
            cookiesAfterDisable: cookies.items
              .filter(({ name, domain }) => !baselineCookieKeys.has(`${name}\u0000${domain}`))
              .map(({ name, domain }) => ({ name, domain })).slice(0, MAX_RECORDED_NAMES),
          };
        }
        return {
          provider: candidate.provider,
          status: "evaluated",
          declaredLegitimateInterest: candidate.declaredLegitimateInterest,
          toggleCount: toggle.count,
          actionsToDisable: disabled.actions + Number(Boolean(save)),
          disabled: true,
          persistedDisabled: true,
          signalHostsAfterDisable: [...flowHosts].filter((item) => !baselineSignalHosts.has(item)).slice(0, MAX_RECORDED_HOSTS),
          completedHostsAfterDisable: [...completedHosts].filter((item) => !baselineCompletedHosts.has(item)).slice(0, MAX_RECORDED_HOSTS),
          cookiesAfterDisable: cookies.items
            .filter(({ name, domain }) => !baselineCookieKeys.has(`${name}\u0000${domain}`))
            .map(({ name, domain }) => ({ name, domain })).slice(0, MAX_RECORDED_NAMES),
        };
      } catch {
        return { ...unknown, actionsToDisable: disabled.actions + Number(Boolean(save)), disabled: true, persistedDisabled: null };
      }
    } catch {
      return unknown;
    }
  } finally {
    await context.close().catch(() => undefined);
  }
}
