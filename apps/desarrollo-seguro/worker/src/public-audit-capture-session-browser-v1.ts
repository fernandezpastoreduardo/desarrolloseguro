import { randomUUID } from "node:crypto";
import { chromium } from "playwright";
import type { BrowserNetworkFailureListener } from "./public-audit-browser-network-failure.js";
import type { PublicAuditCaptureRequestV1 } from "./public-audit-capture-executor-v1.js";
import {
  parsePublicAuditCaptureRequestV1,
} from "./public-audit-capture-executor-v1.js";
import {
  openPublicAuditBrowserNavigationSessionV1,
  type PublicAuditBrowserNavigationResultV1,
  type PublicAuditBrowserNavigationSessionV1,
} from "./public-audit-browser-navigation-producer-v1.js";
import type { PublicAuditCaptureSessionDriverV1 } from "./public-audit-capture-session-runner-v1.js";
import type { PublicAuditCaptureSessionSnapshotV1 } from "./public-audit-capture-session-protocol-v1.js";
import type { PublicAuditCaptureSessionWithdrawalSelectionV1 } from "./public-audit-capture-session-protocol-v1.js";
import {
  capturePublicAuditConsentUiV1,
  type PublicAuditConsentUiCaptureV1,
} from "./public-audit-consent-ui-capture-v1.js";
import { executePublicAuditConsentRejectionActionV1 } from "./public-audit-consent-rejection-action-v1.js";
import type { PublicAuditConsentRejectionPageV1 } from "./public-audit-consent-rejection-action-v1.js";
import { executePublicAuditConsentAcceptanceActionV1 } from "./public-audit-consent-acceptance-action-v1.js";
import type { PublicAuditConsentAcceptanceSelectionV1 } from "./public-audit-consent-acceptance-action-v1.js";
import { executePublicAuditConsentWithdrawalActionV1 } from "./public-audit-consent-withdrawal-action-v1.js";
import { PublicAuditRequestGateV1 } from "./public-audit-request-gate-v1.js";
import {
  PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
  type PublicAuditCaptureLauncherV1,
} from "./public-audit-capture-runner-v1.js";
import type { PublicAuditConsentUiSessionWireV1 } from "./public-audit-consent-ui-wire-v1.js";

type Browser = Awaited<ReturnType<PublicAuditCaptureLauncherV1>>;
type Context = Awaited<ReturnType<Browser["newContext"]>>;
type Page = Awaited<ReturnType<Context["newPage"]>>;
type CdpSession = Awaited<ReturnType<Context["newCDPSession"]>>;

/** Opens one fixed-proxy Chromium context and keeps its page/CDP observer through one consent action. */
export async function openPublicAuditCaptureSessionBrowserV1(options: {
  request: PublicAuditCaptureRequestV1;
  proxyUrl: string | undefined;
  signal: AbortSignal;
  launch?: PublicAuditCaptureLauncherV1;
  onNetworkFailure?: BrowserNetworkFailureListener;
}): Promise<PublicAuditCaptureSessionDriverV1> {
  if (options.proxyUrl !== PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1) {
    throw new Error("public_audit_capture_session_proxy_invalid");
  }
  if (options.signal.aborted) throw new Error("request_aborted");
  const request = parsePublicAuditCaptureRequestV1(options.request);
  const launch = options.launch ?? (chromium.launch.bind(chromium) as unknown as PublicAuditCaptureLauncherV1);
  let browser: Browser | undefined;
  let context: Context | undefined;
  let page: Page | undefined;
  let cdp: CdpSession | undefined;
  let observer: PublicAuditBrowserNavigationSessionV1 | undefined;
  let startupStage: "browser_launch" | "browser_context" | "browser_page" | "cdp_attach" | "network_observer" = "browser_launch";
  let closed = false;
  let rejectedPhase = false;
  let acceptedPhase = false;
  let acceptanceReloaded = false;
  let withdrawalPhase = false;
  let withdrawalReloaded = false;

  try {
    browser = await launch({
      headless: true,
      proxy: { server: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 },
      args: ["--disable-background-networking", "--no-first-run", "--no-default-browser-check"],
    });
    if (options.signal.aborted) throw new Error("request_aborted");
    startupStage = "browser_context";
    context = await browser.newContext();
    startupStage = "browser_page";
    page = await context.newPage();
    startupStage = "cdp_attach";
    cdp = await context.newCDPSession(page);
    startupStage = "network_observer";
    observer = await openPublicAuditBrowserNavigationSessionV1({
      hostname: request.hostname,
      page,
      session: cdp,
      gate: new PublicAuditRequestGateV1(),
      ...(options.onNetworkFailure ? { onNetworkFailure: options.onNetworkFailure } : {}),
    });
  } catch (error) {
    try {
      await cleanup({ observer, cdp, context, browser });
    } catch {
      throw new Error("public_audit_capture_session_cleanup_failed");
    }
    throw safeOpenError(error, startupStage);
  }

  const activeBrowser = requireValue(browser, "browser");
  const activeContext = requireValue(context, "context");
  const activePage = requireValue(page, "page");
  const activeCdp = requireValue(cdp, "cdp");
  const activeObserver = requireValue(observer, "observer");
  let currentCapture: PublicAuditConsentUiCaptureV1 | undefined;
  let baselineNavigation: PublicAuditBrowserNavigationResultV1 | undefined;

  return {
    async navigate() {
      if (closed || baselineNavigation) invalidState();
      if (options.signal.aborted) throw new Error("request_aborted");
      baselineNavigation = await activeObserver.navigate();
      currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp });
      return makeSnapshot(request, baselineNavigation, currentCapture, "before_consent", 1);
    },
    async reject(selection, currentWireCapture) {
      if (closed || !currentCapture || currentWireCapture.phase !== "before_consent") invalidState();
      return executePublicAuditConsentRejectionActionV1({
        page: activePage as Page & PublicAuditConsentRejectionPageV1,
        currentCapture: decodeCapture(currentWireCapture),
        selection,
        captureCurrent: async () => {
          currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp });
          return currentCapture;
        },
        signal: options.signal,
      });
    },
    async accept(selection: PublicAuditConsentAcceptanceSelectionV1, currentWireCapture) {
      if (closed || !currentCapture || currentWireCapture.phase !== "before_consent") invalidState();
      return executePublicAuditConsentAcceptanceActionV1({
        page: activePage as Page & PublicAuditConsentRejectionPageV1,
        currentCapture: decodeCapture(currentWireCapture),
        selection,
        captureCurrent: async () => {
          currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp });
          return currentCapture;
        },
        signal: options.signal,
      });
    },
    setRejectedPhase() {
      if (closed || !baselineNavigation || rejectedPhase || acceptedPhase) invalidState();
      activeObserver.setPhase("rejected");
      rejectedPhase = true;
    },
    async rejectedSnapshot() {
      if (closed || !rejectedPhase) invalidState();
      const navigation = await activeObserver.snapshot();
      currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp });
      return makeSnapshot(request, navigation, currentCapture, "rejected", 2);
    },
    setAcceptedPhase() {
      if (closed || !baselineNavigation || acceptedPhase || rejectedPhase) invalidState();
      activeObserver.setPhase("accepted");
      acceptedPhase = true;
    },
    async acceptedSnapshot() {
      if (closed || !acceptedPhase) invalidState();
      const navigation = await activeObserver.snapshot();
      currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp, phase: "accepted" });
      return makeSnapshot(request, navigation, currentCapture, "accepted", 2);
    },
    async reloadAfterAccept() {
      if (closed || !acceptedPhase || acceptanceReloaded) invalidState();
      acceptanceReloaded = true;
      const navigation = await activeObserver.reload();
      currentCapture = await capturePublicAuditConsentUiV1({ page: activePage, session: activeCdp, phase: "accepted" });
      return makeSnapshot(request, navigation, currentCapture, "accepted", 3);
    },
    async withdraw(selection: PublicAuditCaptureSessionWithdrawalSelectionV1, currentWireCapture) {
      if (closed || !currentCapture || !acceptanceReloaded || withdrawalPhase ||
          currentWireCapture.phase !== "accepted") invalidState();
      return executePublicAuditConsentWithdrawalActionV1({
        page: activePage as Page & PublicAuditConsentRejectionPageV1,
        currentCapture: decodeCapture(currentWireCapture),
        selection,
        captureCurrent: async () => {
          currentCapture = await capturePublicAuditConsentUiV1({
            page: activePage, session: activeCdp, phase: "accepted",
          });
          return currentCapture;
        },
        signal: options.signal,
      });
    },
    setWithdrawnPhase() {
      if (closed || !acceptanceReloaded || withdrawalPhase) invalidState();
      activeObserver.setPhase("withdrawn");
      withdrawalPhase = true;
    },
    async withdrawnSnapshot() {
      if (closed || !withdrawalPhase) invalidState();
      const navigation = await activeObserver.snapshot();
      currentCapture = await capturePublicAuditConsentUiV1({
        page: activePage, session: activeCdp, phase: "after_withdrawal",
      });
      return makeSnapshot(request, navigation, currentCapture, "after_withdrawal", 4);
    },
    async reloadAfterWithdrawal() {
      if (closed || !withdrawalPhase || withdrawalReloaded) invalidState();
      withdrawalReloaded = true;
      const navigation = await activeObserver.reload();
      currentCapture = await capturePublicAuditConsentUiV1({
        page: activePage, session: activeCdp, phase: "after_withdrawal_reload",
      });
      return makeSnapshot(request, navigation, currentCapture, "after_withdrawal_reload", 5);
    },
    async close() {
      if (closed) return;
      closed = true;
      await cleanup({ observer: activeObserver, cdp: activeCdp, context: activeContext, browser: activeBrowser });
    },
  };
}

function makeSnapshot(
  request: PublicAuditCaptureRequestV1,
  navigation: PublicAuditBrowserNavigationResultV1,
  capture: PublicAuditConsentUiCaptureV1,
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload",
  turnId: 1 | 2 | 3 | 4 | 5,
): PublicAuditCaptureSessionSnapshotV1 {
  return {
    protocolVersion: 1,
    kind: "snapshot",
    requestId: request.requestId,
    turnId,
    snapshotId: randomUUID(),
    phase,
    navigation: {
      status: navigation.status,
      causeCode: navigation.causeCode,
      hostname: navigation.hostname,
      finalHostname: navigation.finalHostname,
      redirectChain: navigation.timeline.events
        .filter((event) => event.redirectFollowed && event.redirectToHostname !== null && event.responseStatus !== null)
        .map((event) => ({
          fromHostname: event.hostname,
          toHostname: event.redirectToHostname as string,
          statusCode: event.responseStatus as number,
        })),
      timeline: navigation.timeline,
    },
    consentUi: encodeCapture(capture, phase),
  };
}

function encodeCapture(
  capture: PublicAuditConsentUiCaptureV1,
  phase: "before_consent" | "rejected" | "accepted" | "after_withdrawal" | "after_withdrawal_reload",
): PublicAuditConsentUiSessionWireV1 {
  return {
    status: capture.status,
    causeCode: capture.causeCode,
    phase,
    viewport: capture.viewport,
    screenshotBase64: capture.screenshot ? Buffer.from(capture.screenshot).toString("base64") : null,
    nodes: capture.nodes,
  };
}

function decodeCapture(capture: PublicAuditConsentUiSessionWireV1): PublicAuditConsentUiCaptureV1 {
  return {
    status: capture.status,
    causeCode: capture.causeCode,
    phase: capture.phase === "accepted" || capture.phase === "after_withdrawal" ||
        capture.phase === "after_withdrawal_reload" ? capture.phase : "before_consent",
    viewport: capture.viewport,
    screenshot: capture.screenshotBase64 ? Buffer.from(capture.screenshotBase64, "base64") : null,
    nodes: capture.nodes,
  };
}

async function cleanup(options: {
  observer: PublicAuditBrowserNavigationSessionV1 | undefined;
  cdp: CdpSession | undefined;
  context: Context | undefined;
  browser: Browser | undefined;
}): Promise<void> {
  let failed = false;
  if (options.observer) {
    try { await options.observer.close(); } catch { failed = true; }
  } else if (options.cdp) {
    try { await options.cdp.detach(); } catch { failed = true; }
  }
  if (options.context) {
    try { await options.context.close(); } catch { failed = true; }
  }
  if (options.browser) {
    try { await options.browser.close(); } catch { failed = true; }
  }
  if (failed) throw new Error("public_audit_capture_session_cleanup_failed");
}

function requireValue<T>(value: T | undefined, name: string): T {
  if (!value) throw new Error(`public_audit_capture_session_${name}_missing`);
  return value;
}

function safeOpenError(
  error: unknown,
  stage: "browser_launch" | "browser_context" | "browser_page" | "cdp_attach" | "network_observer",
): Error {
  if (error instanceof Error && error.message === "request_aborted") return new Error("request_aborted");
  const causeCode = {
    browser_launch: "public_audit_capture_session_browser_launch_failed",
    browser_context: "public_audit_capture_session_browser_context_failed",
    browser_page: "public_audit_capture_session_browser_page_failed",
    cdp_attach: "public_audit_capture_session_cdp_attach_failed",
    network_observer: "public_audit_capture_session_network_observer_start_failed",
  }[stage];
  return new Error(causeCode);
}

function invalidState(): never {
  throw new Error("public_audit_capture_session_state_invalid");
}
