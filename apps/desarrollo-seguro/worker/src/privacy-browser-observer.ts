import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { normalizeHostname, parseScanTargetUrl, isThirdPartyPrivacyHost, PRIVACY_BROWSER_BUDGET, type FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import type { PerformanceBrowserEvidence } from "./performance-browser-observer.js";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import {
  PrivacyRequestTimeline,
  type PrivacyRequestEvidence,
} from "./privacy-request-timeline.js";
import { resolvePrivacyObservationStatus } from "./privacy-observation-status.js";
import {
  limitPhaseSnapshot,
  type PrivacyBrowserStateSnapshot,
} from "./privacy-phase-snapshot-policy.js";
import {
  captureCookies,
  captureStateSnapshot,
  MAX_RECORDED_NAMES,
} from "./privacy-browser-state-snapshot.js";
import { safeHostname } from "./privacy-browser-hostname.js";
import { countRejectCandidates } from "./privacy-reject-candidates.js";
import {
  installRequestGate,
  type PrivacyBrowserRequestLedger,
} from "./privacy-browser-request-recorder.js";
export { resolvePrivacyObservationStatus } from "./privacy-observation-status.js";
export type { PrivacyBrowserStateSnapshot } from "./privacy-phase-snapshot-policy.js";
import {
  inspectFirstEntryPolicyLinks,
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
import { runPolicyLinkVisit, UNKNOWN_POLICY_LINK_VISIT } from "./privacy-policy-link-browser-visit.js";
import {
  capturePersistedChoiceState,
  type PrivacyRejectionChoiceEvidence,
} from "./privacy-rejection-persistence-observer.js";
export type { PrivacyRejectionChoiceEvidence } from "./privacy-rejection-persistence-observer.js";
import {
  clickConsentControl,
  findConsentControl,
  inspectConsentControls,
  type ConsentControl,
} from "./privacy-consent-controls.js";
import {
  clickInformationNoticeDismissal,
  inspectInformationNoticeDismissal,
  type InformationNoticeDismissalControl,
} from "./privacy-information-notice-dismissal.js";
import {
  observeConsentWithdrawal,
  withdrawalNotApplicable,
  withdrawalUnavailable,
  type PrivacyConsentWithdrawalEvidence,
} from "./privacy-consent-withdrawal-observer.js";
import {
  attachDidomiResponseRecorder,
  captureDidomiProcedure,
  type PrivacyDidomiObservation,
} from "./privacy-didomi-browser-capture.js";

const NAVIGATION_TIMEOUT_MS = 15_000;
const CONSENT_SETTLE_MS = 1_000;
const CONSENT_DETECTION_TIMEOUT_MS = 5_000;
const CONSENT_DETECTION_POLL_MS = 250;
const ACTION_TIMEOUT_MS = 5_000;
const MAX_RECORDED_HOSTS = 200;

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
  /** Candidatos a control de rechazo en la primera capa (spec public-audit-v2-observation-counters). `null` si no se leyeron. */
  rejectCandidatesEvaluated: number | null;
  acceptVisibleAtFirstLayer: boolean | null;
  rejectVisibleAtFirstLayer: boolean | null;
  actionsToAccept: number | null;
  actionsToReject: number | null;
  preferenceWriteAllowed: boolean;
  rejectionPersistedAfterReload: boolean | null;
  withdrawal?: PrivacyConsentWithdrawalEvidence;
  // Opcional: solo en la fase inicial. Evidencia interna del procedimiento Didomi.
  didomi?: PrivacyDidomiObservation;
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


export type PrivacyBrowserObservation = {
  protocolVersion: 1;
  requestId: string;
  hostname: string;
  status: "complete" | "partial" | "unknown";
  context: { browser: "Chromium"; locale: "es-ES"; timezone: "Europe/Madrid"; viewport: "desktop-1365x768" };
  initial: PrivacyBrowserFlowObservation;
  informationNoticeAcknowledgement?: PrivacyBrowserFlowObservation;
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
  /** Spec public-audit-v2-observation-counters: hay al menos un control de consentimiento en la carga inicial. */
  bannerDetected: boolean | null;
  /** Spec public-audit-v2-observation-counters: candidatos a control de rechazo en la primera capa de la carga inicial. */
  candidatesEvaluated: number | null;
};

const UNKNOWN_FLOW: PrivacyBrowserFlowObservation = {
  status: "unknown",
  pageLoaded: false,
  consentPromptDetected: null,
  rejectCandidatesEvaluated: null,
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
    /** Captura de parámetros de rastreadores (T4). Sin valor, usa la constante por defecto (apagada). */
    trackerCapture?: boolean;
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
  const ledger: PrivacyBrowserRequestLedger = {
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
      () => runFlow(browser!, targetUrl, "initial", gate, ledger, signal, options.inspectPolicyLinks, options.trackerCapture),
      UNKNOWN_FLOW,
    );
    const policyLink = selectFirstEntryPolicyLink(initialBase.firstEntryPolicyLinks);
    const policyLinkVisit = await isolateObservationPhase(
      () => runPolicyLinkVisit(browser!, initialBase, gate, ledger, signal, options.trackerCapture),
      { ...UNKNOWN_POLICY_LINK_VISIT, link: policyLink },
    );
    const initial = applyPolicyLinkDocumentAccess(initialBase, policyLinkVisit);
    const hasInformationalNotice = initial.consentPromptDetected === false &&
      initial.firstEntryPolicyLinks.informationNoticeLink != null;
    const informationNoticeAcknowledgement = hasInformationalNotice
      ? await isolateObservationPhase(
        () => runFlow(browser!, targetUrl, "information_notice", gate, ledger, signal, options.inspectPolicyLinks, options.trackerCapture),
        UNKNOWN_FLOW,
      )
      : undefined;
    const accept = await isolateObservationPhase(
      () => runFlow(browser!, targetUrl, "accept", gate, ledger, signal, undefined, options.trackerCapture),
      UNKNOWN_FLOW,
    );
    const reject = await isolateObservationPhase(
      () => runFlow(browser!, targetUrl, "reject", gate, ledger, signal, undefined, options.trackerCapture),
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
      ...(informationNoticeAcknowledgement ? { informationNoticeAcknowledgement } : {}),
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
      ...(informationNoticeAcknowledgement ? { informationNoticeAcknowledgement } : {}),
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
      bannerDetected: initial.consentPromptDetected,
      candidatesEvaluated: initial.rejectCandidatesEvaluated,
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
      bannerDetected: null,
      candidatesEvaluated: null,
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

async function runFlow(
  browser: Browser,
  targetUrl: string,
  action: "initial" | "accept" | "reject" | "information_notice",
  gate: PrivacyBrowserRequestGate,
  ledger: PrivacyBrowserRequestLedger,
  signal?: AbortSignal,
  inspectPolicyLinks: typeof inspectFirstEntryPolicyLinks = inspectFirstEntryPolicyLinks,
  trackerCapture?: boolean,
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
  const timeline = new PrivacyRequestTimeline({ trackerCapture });
  const completedHosts = new Set<string>();
  try {
    const flowHosts = await installRequestGate(context, gate, ledger, (request) => timeline.markBlocked(request));
    const page = await context.newPage();
    page.setDefaultTimeout(ACTION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
    timeline.attach(page);
    const didomiResponses = action === "initial" ? attachDidomiResponseRecorder(page, safeHostname(targetUrl)) : [];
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
    const rejectCandidatesEvaluated = countRejectCandidates(controls);
    const firstEntryPolicyLinks = action === "initial" || action === "information_notice"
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
        rejectCandidatesEvaluated,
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
      // Sin indicio de Didomi no se añade la clave: la salida coincide con la de antes de la captura.
      const didomi = await captureDidomiProcedure({ context, page, responses: didomiResponses });
      return didomi === null ? captured : { ...captured, didomi };
    }

    if (action === "information_notice" && (hasConsentControls || !firstEntryPolicyLinks.informationNoticeLink)) {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        status: "not_applicable",
        pageLoaded,
        consentPromptDetected: hasConsentControls,
        rejectCandidatesEvaluated,
        acceptVisibleAtFirstLayer: false,
        rejectVisibleAtFirstLayer: false,
        actionsToAccept: 0,
        actionsToReject: 0,
        firstEntryPolicyLinks,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }

    const informationNoticeControl = action === "information_notice"
      ? await inspectInformationNoticeDismissal(page)
      : null;
    if (action === "information_notice" && !informationNoticeControl) {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        pageLoaded,
        consentPromptDetected: false,
        rejectCandidatesEvaluated,
        acceptVisibleAtFirstLayer: false,
        rejectVisibleAtFirstLayer: false,
        actionsToAccept: 0,
        actionsToReject: 0,
        firstEntryPolicyLinks,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }

    if (!hasConsentControls && action !== "information_notice") {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        status: "not_applicable",
        pageLoaded,
        consentPromptDetected: false,
        rejectCandidatesEvaluated,
        acceptVisibleAtFirstLayer: false,
        rejectVisibleAtFirstLayer: false,
        actionsToAccept: 0,
        actionsToReject: 0,
        ...(action === "accept" ? { withdrawal: withdrawalNotApplicable() } : {}),
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }

    const chosen = action === "accept" ? "accept" : "reject";
    let steps = 0;
    let selected: ConsentControl | InformationNoticeDismissalControl | null = action === "information_notice"
      ? informationNoticeControl ?? null
      : findConsentControl(controls, chosen) ?? null;
    if (!selected && action !== "information_notice") {
      const manage = findConsentControl(controls, "manage");
      if (manage && await clickConsentControl(page, manage)) {
        steps += 1;
        await page.waitForTimeout(CONSENT_SETTLE_MS);
        selected = findConsentControl(await inspectConsentControls(page), chosen) ?? null;
      }
    }
    if (!selected || !selected.safeToClick) {
      return await captureFlow(context, page, {
        ...UNKNOWN_FLOW,
        pageLoaded,
        consentPromptDetected: hasConsentControls,
        rejectCandidatesEvaluated,
        phaseEvidence: { ...EMPTY_PHASE_EVIDENCE, beforeChoice: firstLayerSnapshot },
      }, timeline, ledger, flowHosts, completedHosts);
    }
    steps += 1;
    const beforeChoice = await captureStateSnapshot(context, page, timeline.elapsed());
    const preferenceWritesBefore = gate.getAllowedPreferenceWrites();
    gate.armPreferenceWrite();
    let choiceActionAtMs: number | null = null;
    const clicked = action === "information_notice"
      ? await clickInformationNoticeDismissal(page, selected as InformationNoticeDismissalControl, () => { choiceActionAtMs = timeline.setPhase("after_choice"); })
      : await clickConsentControl(page, selected as ConsentControl, () => { choiceActionAtMs = timeline.setPhase("after_choice"); });
    if (!clicked) {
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
    let withdrawal: PrivacyConsentWithdrawalEvidence | undefined;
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
    if ((action === "accept" || action === "reject" || action === "information_notice") && !gate.hasExceededBudget()) {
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
        if (action === "accept") withdrawal = await observeConsentWithdrawal(context, page, gate, timeline);
      } catch {
        if (action === "reject") rejectionPersistedAfterReload = null;
      }
    }
    if (action === "accept" && !withdrawal) withdrawal = withdrawalUnavailable();
    return await captureFlow(context, page, {
      status: "evaluated",
      pageLoaded,
      consentPromptDetected: hasConsentControls,
      rejectCandidatesEvaluated,
      acceptVisibleAtFirstLayer,
      rejectVisibleAtFirstLayer,
      actionsToAccept: action === "accept" ? steps : action === "information_notice" ? 0 : null,
      actionsToReject: action === "reject" ? steps : action === "information_notice" ? 0 : null,
      preferenceWriteAllowed: gate.getAllowedPreferenceWrites() > preferenceWritesBefore,
      rejectionPersistedAfterReload,
      ...(withdrawal ? { withdrawal } : {}),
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

async function captureFlow(
  context: BrowserContext,
  page: Page,
  base: PrivacyBrowserFlowObservation,
  timeline: PrivacyRequestTimeline,
  ledger: PrivacyBrowserRequestLedger,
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
