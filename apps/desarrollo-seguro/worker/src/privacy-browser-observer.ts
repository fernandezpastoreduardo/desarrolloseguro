import { chromium, type Browser, type BrowserContext, type Page, type Request } from "playwright";
import { normalizeHostname, parseScanTargetUrl, isThirdPartyPrivacyHost, PRIVACY_BROWSER_BUDGET, type FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import type { PerformanceBrowserEvidence } from "./performance-browser-observer.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import {
  PrivacyRequestTimeline,
  type PrivacyRequestEvidence,
} from "./privacy-request-timeline.js";
import { PRIVACY_KNOWLEDGE_RULES } from "./privacy-knowledge-catalog.js";
import { resolvePrivacyObservationStatus } from "./privacy-observation-status.js";
import {
  projectOrdinaryCookies,
  projectPolicyLinkCookies,
  projectStorageFrames,
  type RawStorageFrame,
} from "./privacy-browser-snapshot-projection.js";
import {
  limitPhaseSnapshot,
  MAX_PHASE_SNAPSHOT_NAMES,
  type PrivacyBrowserStateSnapshot,
} from "./privacy-phase-snapshot-policy.js";
export { resolvePrivacyObservationStatus } from "./privacy-observation-status.js";
export type { PrivacyBrowserStateSnapshot } from "./privacy-phase-snapshot-policy.js";
import {
  inspectFirstEntryPolicyLinks,
  verifyFirstEntryPolicyDocument,
  type FirstEntryPolicyLinkDiscovery,
} from "./privacy-first-entry-policy-link.js";
import {
  discoverVendorControls,
  MAX_PROVIDER_CONTEXTS,
  runVendorControlCheck,
  type PrivacyVendorControlCheck,
} from "./privacy-vendor-controls-observer.js";
export type { PrivacyVendorControlCheck } from "./privacy-vendor-controls-observer.js";
import {
  applyPolicyLinkDocumentAccess,
  resolveVendorControlCoverage,
  selectFirstEntryPolicyLink,
  unknownVendorControlCheck,
} from "./privacy-observation-result-policy.js";
import {
  clickConsentControl,
  findConsentControl,
  inspectConsentControls,
  inspectVendorToggles,
  type ConsentControl,
  type VendorToggleInspection,
} from "./privacy-consent-controls.js";

const NAVIGATION_TIMEOUT_MS = 15_000;
const CONSENT_SETTLE_MS = 1_000;
const CONSENT_DETECTION_TIMEOUT_MS = 5_000;
const CONSENT_DETECTION_POLL_MS = 250;
const ACTION_TIMEOUT_MS = 5_000;
const MAX_RECORDED_NAMES = 200;
const MAX_RECORDED_HOSTS = 200;
const NONESSENTIAL_TRACKING_CATEGORIES = new Set(["analytics", "advertising", "social", "heatmap"]);

export type PrivacyBrowserInput = {
  protocolVersion: 1;
  requestId: string;
  hostname: string;
  targetUrl?: string;
};

export type PrivacyBrowserFlowObservation = {
  status: "evaluated" | "unknown" | "not_applicable";
  pageLoaded: boolean;
  consentPromptDetected: boolean | null;
  acceptVisibleAtFirstLayer: boolean | null;
  rejectVisibleAtFirstLayer: boolean | null;
  actionsToAccept: number | null;
  actionsToReject: number | null;
  preferenceWriteAllowed: boolean;
  rejectionPersistedAfterReload: boolean | null;
  signalHostsAfterChoice: string[];
  completedHostsAfterChoice: string[];
  cookiesAfterChoice: Array<{ name: string; domain: string; secure: boolean; httpOnly: boolean }>;
  storageKeysAfterChoice: Array<{
    name: string;
    domain: string;
    kind: "local" | "session" | "indexeddb" | "cache" | "window-name";
  }>;
  cookieReadComplete: boolean;
  storageReadComplete: boolean;
  firstEntryPolicyLinks: FirstEntryPolicyLinkDiscovery;
  phaseEvidence: {
    beforeChoice: PrivacyBrowserStateSnapshot | null;
    choiceActionAtMs: number | null;
    afterChoice: PrivacyBrowserStateSnapshot | null;
    reloadStartedAtMs: number | null;
    afterReload: PrivacyBrowserStateSnapshot | null;
    rejectionChoiceStateAfterReload: "rejected" | "not_rejected" | "unknown";
    rejectionChoiceEvidence: PrivacyRejectionChoiceEvidence | null;
    networkRequests: PrivacyRequestEvidence[];
    networkRequestsComplete: boolean;
  };
};

export type PrivacyRejectionChoiceEvidence = {
  state: "rejected" | "not_rejected" | "unknown";
  capturedAtMs: number;
  preferencesVisible: boolean;
  visibleToggleCount: number;
  unmatchedToggleCount: number;
  providers: Array<{ provider: string; state: "enabled" | "disabled" | "unknown" }>;
};

export type PrivacyBrowserObservation = {
  protocolVersion: 1;
  requestId: string;
  hostname: string;
  status: "complete" | "partial" | "unknown";
  context: { browser: "Chromium"; locale: "es-ES"; timezone: "Europe/Madrid"; viewport: "desktop-1365x768" };
  initial: PrivacyBrowserFlowObservation;
  policyLinkVisit: FirstEntryPolicyLinkVisit;
  accept: PrivacyBrowserFlowObservation;
  reject: PrivacyBrowserFlowObservation;
  vendorControlCoverage: "complete" | "partial" | "unknown" | "not_applicable";
  vendorControlCount: number;
  vendorControls: PrivacyVendorControlCheck[];
  requestCount: number;
  blockedRequestCount: number;
  requestBudgetExceeded: boolean;
  thirdPartyRequestHosts: string[];
  receivedBytes: number | null;
  performance?: PerformanceBrowserEvidence;
};

type RequestLedger = {
  requestCount: number;
  blockedRequestCount: number;
  thirdPartyRequestHosts: Set<string>;
  signalHosts: Set<string>;
  overflow: boolean;
};

const UNKNOWN_FLOW: PrivacyBrowserFlowObservation = {
  status: "unknown",
  pageLoaded: false,
  consentPromptDetected: null,
  acceptVisibleAtFirstLayer: null,
  rejectVisibleAtFirstLayer: null,
  actionsToAccept: null,
  actionsToReject: null,
  preferenceWriteAllowed: false,
  rejectionPersistedAfterReload: null,
  signalHostsAfterChoice: [],
  completedHostsAfterChoice: [],
  cookiesAfterChoice: [],
  storageKeysAfterChoice: [],
  cookieReadComplete: false,
  storageReadComplete: false,
  firstEntryPolicyLinks: { status: "unknown", consentComponentDetected: null, consentComponentLink: null, consentComponentDocumentAccess: "unknown", informationNoticeLink: null, informationNoticeDocumentAccess: "unknown", footerLink: null, footerLinkDocumentAccess: "unknown" },
  phaseEvidence: {
    beforeChoice: null,
    choiceActionAtMs: null,
    afterChoice: null,
    reloadStartedAtMs: null,
    afterReload: null,
    rejectionChoiceStateAfterReload: "unknown",
    rejectionChoiceEvidence: null,
    networkRequests: [],
    networkRequestsComplete: true,
  },
};

const UNKNOWN_POLICY_LINK_VISIT: FirstEntryPolicyLinkVisit = {
  status: "unknown",
  link: null,
  documentAccess: "unknown",
  navigationStartedAtMs: null,
  beforeNavigation: null,
  afterNavigation: null,
};

const EMPTY_PHASE_EVIDENCE: PrivacyBrowserFlowObservation["phaseEvidence"] = {
  beforeChoice: null,
  choiceActionAtMs: null,
  afterChoice: null,
  reloadStartedAtMs: null,
  afterReload: null,
  rejectionChoiceStateAfterReload: "unknown",
  rejectionChoiceEvidence: null,
  networkRequests: [],
  networkRequestsComplete: true,
};

/** Runs one read-only baseline and isolated accept/reject flows through the egress proxy. */
export async function observePrivacyBehavior(
  input: PrivacyBrowserInput,
  options: {
    proxyUrl: string;
    signal?: AbortSignal;
    launchBrowser?: typeof chromium.launch;
    inspectPolicyLinks?: typeof inspectFirstEntryPolicyLinks;
  },
): Promise<PrivacyBrowserObservation> {
  const hostname = normalizeHostname(input.hostname);
  let targetUrl = `https://${hostname}/`;
  if (input.targetUrl !== undefined) {
    const target = parseScanTargetUrl(input.targetUrl);
    if (target.hostname !== hostname) throw new Error("privacy_browser_request_invalid");
    targetUrl = target.targetUrl;
  }
  if (input.protocolVersion !== 1 || !/^[0-9a-f-]{36}$/iu.test(input.requestId)) throw new Error("privacy_browser_request_invalid");
  if (typeof options.proxyUrl !== "string" || !options.proxyUrl.startsWith("http://")) throw new Error("privacy_browser_proxy_invalid");
  const gate = new PrivacyBrowserRequestGate({
    requestedHostname: hostname,
    isThirdPartyHost: isThirdPartyPrivacyHost,
    maxRequests: PRIVACY_BROWSER_BUDGET.requests,
  });
  const ledger: RequestLedger = {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set(),
    signalHosts: new Set(),
    overflow: false,
  };
  const launch = options.launchBrowser ?? chromium.launch.bind(chromium);
  const deadlineSignal = AbortSignal.timeout(PRIVACY_BROWSER_BUDGET.durationMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadlineSignal]) : deadlineSignal;
  let browser: Browser | undefined;
  try {
    if (signal.aborted) throw new Error("request_aborted");
    browser = await launch({
      headless: true,
      proxy: { server: options.proxyUrl, bypass: "<-loopback>" },
      args: ["--disable-background-networking", "--disable-component-update", "--disable-sync", "--no-first-run", "--disable-dev-shm-usage"],
    });
    const initialBase = await isolateObservationPhase(
      () => runFlow(browser!, targetUrl, "initial", gate, ledger, signal, options.inspectPolicyLinks),
      UNKNOWN_FLOW,
    );
    const policyLink = selectFirstEntryPolicyLink(initialBase.firstEntryPolicyLinks);
    const policyLinkVisit = await isolateObservationPhase(
      () => runPolicyLinkVisit(browser!, initialBase, gate, ledger, signal),
      { ...UNKNOWN_POLICY_LINK_VISIT, link: policyLink },
    );
    const initial = applyPolicyLinkDocumentAccess(initialBase, policyLinkVisit);
    const accept = await isolateObservationPhase(
      () => runFlow(browser!, targetUrl, "accept", gate, ledger, signal),
      UNKNOWN_FLOW,
    );
    const reject = await isolateObservationPhase(
      () => runFlow(browser!, targetUrl, "reject", gate, ledger, signal),
      UNKNOWN_FLOW,
    );
    const discovery = await isolateObservationPhase(
      () => discoverVendorControls({
        browser: browser!,
        targetUrl,
        consentPromptDetected: initial.consentPromptDetected,
        gate,
        ledger,
        signal,
        runtime: { installRequestGate, captureCookies, safeHostname },
      }),
      { status: "unknown", visibleCount: 0, candidates: [] },
    );
    const vendorControls: PrivacyVendorControlCheck[] = [];
    if (discovery.status !== "not_applicable") {
      for (const candidate of discovery.candidates.slice(0, MAX_PROVIDER_CONTEXTS)) {
        if (signal.aborted || gate.hasExceededBudget()) break;
        vendorControls.push(await isolateObservationPhase(
          () => runVendorControlCheck({
            browser: browser!,
            targetUrl,
            candidate,
            gate,
            ledger,
            signal,
            runtime: { installRequestGate, captureCookies, safeHostname },
          }),
          unknownVendorControlCheck(candidate),
        ));
      }
    }
    const vendorControlCoverage = resolveVendorControlCoverage(discovery, vendorControls);
    const policyLinkVisitComplete = policyLinkVisit.link === null ||
      policyLinkVisit.status === "evaluated" || policyLinkVisit.status === "not_applicable";
    const status = resolvePrivacyObservationStatus({
      flows: [initial, accept, reject],
      requestCount: ledger.requestCount,
      budgetExceeded: gate.hasExceededBudget(),
      overflow: ledger.overflow,
      vendorControlsComplete: vendorControlCoverage === "complete" || vendorControlCoverage === "not_applicable",
      policyLinkVisitComplete,
    });
    return {
      protocolVersion: 1,
      requestId: input.requestId,
      hostname,
      status,
      context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
      initial,
      policyLinkVisit,
      accept,
      reject,
      vendorControlCoverage,
      vendorControlCount: discovery.visibleCount,
      vendorControls,
      requestCount: ledger.requestCount,
      blockedRequestCount: ledger.blockedRequestCount,
      requestBudgetExceeded: gate.hasExceededBudget(),
      thirdPartyRequestHosts: [...ledger.thirdPartyRequestHosts].slice(0, MAX_RECORDED_HOSTS),
      receivedBytes: null,
    };
  } catch {
    return {
      protocolVersion: 1,
      requestId: input.requestId,
      hostname,
      status: "unknown",
      context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
      initial: UNKNOWN_FLOW,
      policyLinkVisit: UNKNOWN_POLICY_LINK_VISIT,
      accept: UNKNOWN_FLOW,
      reject: UNKNOWN_FLOW,
      vendorControlCoverage: "unknown",
      vendorControlCount: 0,
      vendorControls: [],
      requestCount: ledger.requestCount,
      blockedRequestCount: ledger.blockedRequestCount,
      requestBudgetExceeded: gate.hasExceededBudget(),
      thirdPartyRequestHosts: [...ledger.thirdPartyRequestHosts].slice(0, MAX_RECORDED_HOSTS),
      receivedBytes: null,
    };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

async function isolateObservationPhase<T>(
  operation: () => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await operation();
  } catch {
    return fallback;
  }
}

async function runPolicyLinkVisit(
  browser: Browser,
  initial: PrivacyBrowserFlowObservation,
  gate: PrivacyBrowserRequestGate,
  ledger: RequestLedger,
  signal?: AbortSignal,
): Promise<FirstEntryPolicyLinkVisit> {
  const initialLink = selectFirstEntryPolicyLink(initial.firstEntryPolicyLinks);
  if (!initialLink) {
    return {
      status: initial.firstEntryPolicyLinks.status === "unknown" ? "unknown" : "not_applicable",
      link: null,
      documentAccess: initial.firstEntryPolicyLinks.status === "unknown" ? "unknown" : "not_checked",
      navigationStartedAtMs: null,
      beforeNavigation: null,
      afterNavigation: null,
    };
  }
  if (signal?.aborted || gate.hasExceededBudget()) return { ...UNKNOWN_POLICY_LINK_VISIT, link: initialLink };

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
    const timeline = new PrivacyRequestTimeline();
    await installRequestGate(context, gate, ledger, (request) => timeline.markBlocked(request));
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    timeline.attach(page);
    const beforeNavigation = await capturePolicyLinkStateSnapshot(context, page, timeline.elapsed());
    if (signal?.aborted || gate.hasExceededBudget()) {
      return {
        status: "unknown",
        link: initialLink,
        documentAccess: "unknown",
        navigationStartedAtMs: null,
        beforeNavigation,
        afterNavigation: null,
      };
    }
    const navigationStartedAtMs = timeline.setPhase("after_policy_link");
    const documentAccess = await verifyFirstEntryPolicyDocument(page, initialLink);
    await page.waitForTimeout(CONSENT_SETTLE_MS);
    const afterNavigation = await capturePolicyLinkStateSnapshot(context, page, timeline.elapsed());
    const complete = beforeNavigation.cookieReadComplete && beforeNavigation.storageReadComplete &&
      afterNavigation.cookieReadComplete && afterNavigation.storageReadComplete;
    return {
      status: complete ? "evaluated" : "unknown",
      link: initialLink,
      documentAccess,
      navigationStartedAtMs,
      beforeNavigation,
      afterNavigation,
    };
  } catch {
    return { ...UNKNOWN_POLICY_LINK_VISIT, link: initialLink };
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function runFlow(
  browser: Browser,
  targetUrl: string,
  action: "initial" | "accept" | "reject",
  gate: PrivacyBrowserRequestGate,
  ledger: RequestLedger,
  signal?: AbortSignal,
  inspectPolicyLinks: typeof inspectFirstEntryPolicyLinks = inspectFirstEntryPolicyLinks,
): Promise<PrivacyBrowserFlowObservation> {
  if (signal?.aborted || gate.hasExceededBudget()) return UNKNOWN_FLOW;
  const context = await browser.newContext({
    acceptDownloads: false,
    colorScheme: "light",
    javaScriptEnabled: true,
    locale: "es-ES",
    serviceWorkers: "block",
    timezoneId: "Europe/Madrid",
    viewport: { width: 1365, height: 768 },
  });
  let pageLoaded = false;
  const timeline = new PrivacyRequestTimeline();
  const completedHosts = new Set<string>();
  try {
    const flowHosts = await installRequestGate(context, gate, ledger, (request) => timeline.markBlocked(request));
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    timeline.attach(page);
    page.on("requestfinished", (request) => {
      const requestHostname = safeHostname(request.url());
      if (requestHostname) completedHosts.add(requestHostname);
    });
    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded" });
      pageLoaded = true;
    } catch {
      const captured = await captureFlow(context, page, { ...UNKNOWN_FLOW, pageLoaded }, timeline, ledger, flowHosts, completedHosts);
      return { ...captured, cookieReadComplete: false, storageReadComplete: false };
    }
    const controls = await waitForConsentControls(page, () => signal?.aborted === true || gate.hasExceededBudget());
    if (controls === null) {
      return await captureFlow(context, page, { ...UNKNOWN_FLOW, pageLoaded }, timeline, ledger, flowHosts, completedHosts);
    }
    context.on("page", (openedPage) => {
      if (openedPage !== page) void openedPage.close().catch(() => undefined);
    });
    const hasConsentControls = controls.length > 0;
    const firstEntryPolicyLinks = action === "initial"
      ? await inspectPolicyLinks(page, hasConsentControls)
      : UNKNOWN_FLOW.firstEntryPolicyLinks;
    const acceptVisibleAtFirstLayer = controls.some(({ kind }) => kind === "accept");
    const rejectVisibleAtFirstLayer = controls.some(({ kind }) => kind === "reject");
    const firstLayerSnapshot = await captureStateSnapshot(context, page, timeline.elapsed());
    if (action === "initial") {
      const captured = await captureFlow(context, page, {
        status: "evaluated",
        pageLoaded,
        consentPromptDetected: hasConsentControls,
        acceptVisibleAtFirstLayer,
        rejectVisibleAtFirstLayer,
        actionsToAccept: acceptVisibleAtFirstLayer ? 1 : hasConsentControls ? null : 0,
        actionsToReject: rejectVisibleAtFirstLayer ? 1 : hasConsentControls ? null : 0,
        preferenceWriteAllowed: false,
        rejectionPersistedAfterReload: null,
        signalHostsAfterChoice: [],
        completedHostsAfterChoice: [],
        cookiesAfterChoice: [],
        storageKeysAfterChoice: [],
        cookieReadComplete: false,
        storageReadComplete: false,
        firstEntryPolicyLinks,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
      return captured;
    }

    if (!hasConsentControls) {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        status: "not_applicable",
        pageLoaded,
        consentPromptDetected: false,
        acceptVisibleAtFirstLayer: false,
        rejectVisibleAtFirstLayer: false,
        actionsToAccept: 0,
        actionsToReject: 0,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }

    const chosen = action === "accept" ? "accept" : "reject";
    let steps = 0;
    let selected = findConsentControl(controls, chosen);
    if (!selected) {
      const manage = findConsentControl(controls, "manage");
      if (manage && await clickConsentControl(page, manage)) {
        steps += 1;
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        selected = findConsentControl(await inspectConsentControls(page), chosen);
      }
    }
    if (!selected || !selected.safeToClick) {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        pageLoaded,
        consentPromptDetected: hasConsentControls,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }
    steps += 1;
    const beforeChoice = await captureStateSnapshot(context, page, timeline.elapsed());
    const preferenceWritesBefore = gate.getAllowedPreferenceWrites();
    gate.armPreferenceWrite();
    let choiceActionAtMs: number | null = null;
    if (!await clickConsentControl(page, selected, () => { choiceActionAtMs = timeline.setPhase("after_choice"); })) {
      return await captureFlow(context, page, { ...UNKNOWN_FLOW, pageLoaded,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice, choiceActionAtMs } }, timeline, ledger, flowHosts, completedHosts);
    }
    const afterChoice = await captureStateSnapshot(context, page, timeline.elapsed());
    await page.waitForTimeout(CONSENT_SETTLE_MS);
    const hostsAfterChoice = [...flowHosts];
    let afterReload: PrivacyBrowserStateSnapshot | null = null;
    let reloadStartedAtMs: number | null = null;
    let rejectionPersistedAfterReload: boolean | null = null;
    let rejectionChoiceEvidence: PrivacyRejectionChoiceEvidence | null = null;
    let legacyFinalSnapshot: PrivacyBrowserStateSnapshot | undefined;
    let legacyFlowHosts: Set<string> | undefined;
    let legacyCompletedHosts: Set<string> | undefined;
    if (action === "accept") {
      // Preserve the legacy post-choice inventory while recording the reload
      // as a separate phase. This snapshot does not assert that acceptance
      // persisted; only rejection has a dedicated persisted-choice check.
      legacyFinalSnapshot = await captureStateSnapshot(context, page, timeline.elapsed(), MAX_RECORDED_NAMES);
      legacyFlowHosts = new Set(flowHosts);
      legacyCompletedHosts = new Set(completedHosts);
    }
    if ((action === "accept" || action === "reject") && !gate.hasExceededBudget()) {
      try {
        reloadStartedAtMs = timeline.setPhase("after_reload");
        await page.reload({ waitUntil: "domcontentloaded" });
        const reloadedSnapshot = await captureStateSnapshot(context, page, timeline.elapsed(), MAX_RECORDED_NAMES);
        afterReload = limitPhaseSnapshot(reloadedSnapshot);
        if (action === "reject") {
          const afterReloadControls = await inspectConsentControls(page);
          rejectionPersistedAfterReload = !afterReloadControls.some(({ kind }) => kind === "accept" || kind === "reject");
          legacyFinalSnapshot = reloadedSnapshot;
          legacyFlowHosts = new Set(flowHosts);
          legacyCompletedHosts = new Set(completedHosts);
          rejectionChoiceEvidence = await capturePersistedChoiceState(page, gate, timeline);
        }
      } catch {
        if (action === "reject") rejectionPersistedAfterReload = null;
      }
    }
    return await captureFlow(context, page, {
      status: "evaluated",
      pageLoaded,
      consentPromptDetected: hasConsentControls,
      acceptVisibleAtFirstLayer,
      rejectVisibleAtFirstLayer,
      actionsToAccept: action === "accept" ? steps : null,
      actionsToReject: action === "reject" ? steps : null,
      preferenceWriteAllowed: gate.getAllowedPreferenceWrites() > preferenceWritesBefore,
      rejectionPersistedAfterReload,
      signalHostsAfterChoice: hostsAfterChoice,
      completedHostsAfterChoice: [],
      cookiesAfterChoice: [],
      storageKeysAfterChoice: [],
      cookieReadComplete: false,
      storageReadComplete: false,
      firstEntryPolicyLinks: UNKNOWN_FLOW.firstEntryPolicyLinks,
      phaseEvidence: { beforeChoice, choiceActionAtMs, afterChoice, reloadStartedAtMs, afterReload,
        rejectionChoiceStateAfterReload: rejectionChoiceEvidence?.state ?? "unknown",
        rejectionChoiceEvidence,
        networkRequests: [], networkRequestsComplete: true },
    }, timeline, ledger, legacyFlowHosts ?? flowHosts, legacyCompletedHosts ?? completedHosts, legacyFinalSnapshot);
  } finally {
    await context.close().catch(() => undefined);
  }
}

async function waitForConsentControls(
  page: Page,
  shouldStop: () => boolean,
): Promise<ConsentControl[] | null> {
  const maxPolls = Math.ceil(CONSENT_DETECTION_TIMEOUT_MS / CONSENT_DETECTION_POLL_MS);
  for (let poll = 0; poll <= maxPolls; poll += 1) {
    if (shouldStop()) return null;
    const controls = await inspectConsentControls(page);
    if (controls.length > 0) return controls;
    if (poll === maxPolls) return [];
    await page.waitForTimeout(CONSENT_DETECTION_POLL_MS);
  }
  return [];
}

async function capturePersistedChoiceState(
  page: Page,
  gate: PrivacyBrowserRequestGate,
  timeline: PrivacyRequestTimeline,
): Promise<PrivacyRejectionChoiceEvidence> {
  gate.disarmPreferenceWrite();
  timeline.setPhase("cmp_inspection");
  const providers = [...new Set(PRIVACY_KNOWLEDGE_RULES
    .filter(({ category }) => NONESSENTIAL_TRACKING_CATEGORIES.has(category))
    .map(({ provider }) => provider))];
  let controls = await inspectConsentControls(page);
  let preferencesVisible = controls.some(({ kind }) => kind === "save");
  let inspection: VendorToggleInspection = { toggles: [], visibleCount: 0, unmatchedCount: 0 };
  if (preferencesVisible) inspection = await inspectVendorToggles(page, providers);
  else {
    const manage = findConsentControl(controls, "manage");
    if (manage && await clickConsentControl(page, manage)) {
      await page.waitForTimeout(CONSENT_SETTLE_MS);
      controls = await inspectConsentControls(page);
      inspection = await inspectVendorToggles(page, providers);
      preferencesVisible = controls.some(({ kind }) => kind === "save") ||
        (inspection.visibleCount > 0 && inspection.toggles.length > 0);
    }
  }
  const providerStates = inspection.toggles.map(({ provider, enabled }) => ({
    provider,
    state: enabled === null ? "unknown" as const : enabled ? "enabled" as const : "disabled" as const,
  }));
  const hasEnabledProvider = inspection.toggles.some(({ enabled }) => enabled === true);
  const hasUnknownProvider = inspection.toggles.some(({ enabled }) => enabled === null);
  const state = hasEnabledProvider
    ? "not_rejected"
    : !preferencesVisible || inspection.visibleCount === 0 || inspection.toggles.length === 0 ||
        inspection.unmatchedCount > 0 || hasUnknownProvider
      ? "unknown"
      : "rejected";
  return {
    state,
    capturedAtMs: timeline.elapsed(),
    preferencesVisible,
    visibleToggleCount: inspection.visibleCount,
    unmatchedToggleCount: inspection.unmatchedCount,
    providers: providerStates,
  };
}

async function installRequestGate(
  context: BrowserContext,
  gate: PrivacyBrowserRequestGate,
  ledger: RequestLedger,
  markRequestBlocked?: (request: Request) => void,
): Promise<Set<string>> {
  const flowHosts = new Set<string>();
  await context.route("**/*", async (route) => {
    const request = route.request();
    const decision = gate.inspect(request.url(), request.method());
    ledger.requestCount = gate.getRequestCount();
    if (decision.hostname) {
      ledger.signalHosts.add(decision.hostname);
      flowHosts.add(decision.hostname);
      if (decision.thirdParty) ledger.thirdPartyRequestHosts.add(decision.hostname);
    }
    if (!decision.allowed) {
      markRequestBlocked?.(request);
      ledger.blockedRequestCount += 1;
      if (decision.reason === "request_budget_exceeded") ledger.overflow = true;
      await route.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    await route.fallback().catch(() => undefined);
  });
  await context.routeWebSocket("**/*", (socket) => {
    const decision = gate.inspect(socket.url(), "WEBSOCKET");
    ledger.requestCount = gate.getRequestCount();
    if (decision.hostname) {
      ledger.signalHosts.add(decision.hostname);
      flowHosts.add(decision.hostname);
      if (decision.thirdParty) ledger.thirdPartyRequestHosts.add(decision.hostname);
    }
    ledger.blockedRequestCount += 1;
    if (decision.reason === "request_budget_exceeded") ledger.overflow = true;
    socket.close({ code: 1008, reason: "websocket_blocked" });
  });
  return flowHosts;
}

async function captureFlow(
  context: BrowserContext,
  page: Page,
  base: PrivacyBrowserFlowObservation,
  timeline: PrivacyRequestTimeline,
  ledger: RequestLedger,
  flowHosts: Set<string>,
  completedHosts: Set<string>,
  finalSnapshotOverride?: PrivacyBrowserStateSnapshot,
): Promise<PrivacyBrowserFlowObservation> {
  const finalSnapshot = finalSnapshotOverride ?? await captureStateSnapshot(context, page, timeline.elapsed(), MAX_RECORDED_NAMES);
  const trackedRequests = await timeline.snapshot();
  const phaseEvidence = { ...base.phaseEvidence,
    networkRequests: trackedRequests.events,
    networkRequestsComplete: trackedRequests.complete,
  };
  const cookiesAfterChoice = base.cookiesAfterChoice.length > 0 ? base.cookiesAfterChoice : finalSnapshot.cookies;
  const storageKeysAfterChoice = base.storageKeysAfterChoice.length > 0 ? base.storageKeysAfterChoice : finalSnapshot.storageKeys;
  if (!finalSnapshot.cookieReadComplete || !finalSnapshot.storageReadComplete || ledger.signalHosts.size > MAX_RECORDED_HOSTS) {
    ledger.overflow = true;
  }
  return {
    ...base,
    status: finalSnapshot.cookieReadComplete && finalSnapshot.storageReadComplete ? base.status : "unknown",
    cookieReadComplete: finalSnapshot.cookieReadComplete,
    storageReadComplete: finalSnapshot.storageReadComplete,
    signalHostsAfterChoice: base.signalHostsAfterChoice.length > 0
      ? base.signalHostsAfterChoice
      : [...flowHosts].slice(0, MAX_RECORDED_HOSTS),
    completedHostsAfterChoice: [...completedHosts].slice(0, MAX_RECORDED_HOSTS),
    cookiesAfterChoice,
    storageKeysAfterChoice,
    phaseEvidence,
  };
}

async function captureStateSnapshot(
  context: BrowserContext,
  page: Page,
  capturedAtMs: number,
  maxNames = MAX_PHASE_SNAPSHOT_NAMES,
): Promise<PrivacyBrowserStateSnapshot> {
  const [cookies, storage] = await Promise.all([captureCookies(context, maxNames), captureStorageKeys(page, maxNames)]);
  return {
    capturedAtMs,
    cookies: cookies.items,
    storageKeys: storage.items,
    cookieReadComplete: cookies.complete,
    storageReadComplete: storage.complete,
  };
}

async function capturePolicyLinkStateSnapshot(
  context: BrowserContext,
  page: Page,
  capturedAtMs: number,
): Promise<NonNullable<FirstEntryPolicyLinkVisit["afterNavigation"]>> {
  let cookies: NonNullable<FirstEntryPolicyLinkVisit["afterNavigation"]>["cookies"] = [];
  let cookieReadComplete: boolean;
  try {
    const captured = await context.cookies();
    const projection = projectPolicyLinkCookies(captured, MAX_RECORDED_NAMES);
    cookieReadComplete = projection.complete;
    cookies = projection.items;
  } catch {
    cookieReadComplete = false;
  }
  const storage = await captureStorageKeys(page, MAX_RECORDED_NAMES);
  return {
    capturedAtMs,
    cookies,
    storageKeys: storage.items,
    cookieReadComplete,
    storageReadComplete: storage.complete,
  };
}

async function captureCookies(
  context: BrowserContext,
  maxNames = MAX_RECORDED_NAMES,
): Promise<{ items: PrivacyBrowserFlowObservation["cookiesAfterChoice"]; complete: boolean }> {
  try {
    return projectOrdinaryCookies(await context.cookies(), maxNames);
  } catch {
    return { items: [], complete: false };
  }
}

async function captureStorageKeys(
  page: Page,
  maxNames = MAX_RECORDED_NAMES,
): Promise<{ items: PrivacyBrowserFlowObservation["storageKeysAfterChoice"]; complete: boolean }> {
  const frames: RawStorageFrame[] = [];
  let initialComplete = true;
  for (const frame of page.frames()) {
    const domain = safeHostname(frame.url());
    if (!domain) continue;
    try {
      const result = await frame.evaluate(async () => {
        const entries: Array<{ name: string; kind: "local" | "session" | "indexeddb" | "cache" | "window-name" }> = [];
        let frameComplete = true;
        try {
          for (let index = 0; index < localStorage.length; index += 1) {
            const name = localStorage.key(index);
            if (name) entries.push({ name, kind: "local" });
          }
          for (let index = 0; index < sessionStorage.length; index += 1) {
            const name = sessionStorage.key(index);
            if (name) entries.push({ name, kind: "session" });
          }
        } catch {
          frameComplete = false;
        }
        try {
          if (typeof indexedDB.databases !== "function") frameComplete = false;
          else for (const database of await indexedDB.databases()) {
            if (database.name) entries.push({ name: database.name, kind: "indexeddb" });
          }
        } catch {
          frameComplete = false;
        }
        try {
          if (typeof caches?.keys !== "function") frameComplete = false;
          else for (const cacheName of await caches.keys()) entries.push({ name: cacheName, kind: "cache" });
        } catch {
          frameComplete = false;
        }
        if (window.name) entries.push({ name: "window.name", kind: "window-name" });
        return { entries, complete: frameComplete };
      });
      frames.push({ domain, entries: result.entries, complete: result.complete });
    } catch {
      initialComplete = false;
    }
  }
  return projectStorageFrames(frames, maxNames, initialComplete);
}

function safeHostname(urlInput: string): string | null {
  try {
    const url = new URL(urlInput);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return normalizeHostname(url.hostname);
  } catch {
    return null;
  }
}
