import { PUBLIC_AUDIT_RUN_VERSION, type PublicAuditRunV1 } from "@desarrolloseguro/core";
import { chromium } from "playwright";
import type { Locator } from "playwright";
import {
  parsePublicAuditCaptureRequestV1,
  serializePublicAuditCaptureResponseV1,
  type PublicAuditCaptureRequestV1,
  type PublicAuditCaptureResponseV1,
} from "./public-audit-capture-executor-v1.js";
import { capturePublicAuditBrowserNavigationV1 } from "./public-audit-browser-navigation-producer-v1.js";
import type { BrowserNetworkFailureListener } from "./public-audit-browser-network-failure.js";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { PublicAuditRequestGateV1 } from "./public-audit-request-gate-v1.js";
import { capturePublicAuditConsentUiV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditConsentUiWireV1 } from "./public-audit-consent-ui-wire-v1.js";

/** Cleartext is confined to the per-run Docker internal network; the proxy alone has egress. */
export const PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 = "http://public-capture-proxy:3128"; // NOSONAR
export const PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1 = 4 * 1024;
const PROFILE_VERSION = "public-profile-1";
const RULES_VERSION = "rules-1";

type CapturePage = {
  goto: (url: string, options: { waitUntil: "domcontentloaded"; timeout: number }) => Promise<unknown>;
  url: () => string;
  waitForTimeout: (milliseconds: number) => Promise<void>;
  locator: (selector: string) => Locator;
  screenshot: (options: {
    fullPage: false;
    type: "png";
    animations: "disabled";
    caret: "hide";
    mask: Locator[];
    maskColor: "#000000";
  }) => Promise<Uint8Array>;
  viewportSize: () => { width: number; height: number } | null;
};
type CaptureSession = PublicAuditCdpSessionV1 & { detach: () => Promise<void> };
type CaptureContext = {
  newPage: () => Promise<CapturePage>;
  newCDPSession: (page: CapturePage) => Promise<CaptureSession>;
  close: () => Promise<void>;
};
type CaptureBrowser = { newContext: () => Promise<CaptureContext>; close: () => Promise<void> };
export type PublicAuditCaptureLauncherV1 = (options: {
  headless: true;
  proxy: { server: string };
  args: string[];
}) => Promise<CaptureBrowser>;

/** Executes one isolated, partial public navigation using only the fixed proxy. */
export async function runPublicAuditCaptureV1(
  input: unknown,
  proxyUrl: string | undefined,
  launch: PublicAuditCaptureLauncherV1 = chromium.launch as unknown as PublicAuditCaptureLauncherV1,
  now: () => Date = () => new Date(),
  onNetworkFailure?: BrowserNetworkFailureListener,
): Promise<PublicAuditCaptureResponseV1> {
  const request = parsePublicAuditCaptureRequestV1(input);
  if (proxyUrl !== PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1) {
    return responseFor(request, "failed", "capture_protocol_failed", now(), "capture_protocol_failed", {
      finalHostname: request.hostname,
      redirectChain: [],
    }, emptyConsentCapture("failed", "capture_protocol_failed"));
  }

  const startedAt = now();
  let browser: CaptureBrowser | undefined;
  let context: CaptureContext | undefined;
  let captureStatus: PublicAuditCaptureResponseV1["captureStatus"];
  let causeCode: string | null;
  let finalHostname = request.hostname;
  let redirectChain: PublicAuditRunV1["redirectChain"] = [];
  let consentUiCapture = emptyConsentCapture("failed", "capture_protocol_failed");
  try {
    browser = await launch({
      headless: true,
      proxy: { server: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 },
      args: ["--disable-background-networking", "--no-first-run", "--no-default-browser-check"],
    });
    context = await browser.newContext();
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    const navigation = await capturePublicAuditBrowserNavigationV1({
      hostname: request.hostname,
      page,
      session,
      gate: new PublicAuditRequestGateV1(),
      ...(onNetworkFailure ? { onNetworkFailure } : {}),
    });
    if (navigation.status === "complete") {
      const consentSession = await context.newCDPSession(page);
      try {
        const consentCapture = await capturePublicAuditConsentUiV1({ page, session: consentSession });
        consentUiCapture = {
          status: consentCapture.status,
          causeCode: consentCapture.causeCode,
          phase: "before_consent",
          viewport: consentCapture.viewport,
          screenshotBase64: consentCapture.screenshot ? Buffer.from(consentCapture.screenshot).toString("base64") : null,
          nodes: consentCapture.nodes,
        };
      } finally {
        await consentSession.detach();
      }
    }
    finalHostname = navigation.finalHostname;
    redirectChain = navigation.timeline.events
      .filter((event) => event.redirectToHostname !== null && event.responseStatus !== null)
      .map((event) => ({
        fromHostname: event.hostname,
        toHostname: event.redirectToHostname as string,
        statusCode: event.responseStatus as number,
      }));
    captureStatus = navigation.status === "complete" ? "complete"
      : navigation.status === "incomplete" ? "incomplete" : "failed";
    causeCode = navigation.causeCode;
  } catch {
    captureStatus = "failed";
    causeCode = "capture_navigation_failed";
  }

  let cleanupFailed = false;
  try { await context?.close(); } catch { cleanupFailed = true; }
  try { await browser?.close(); } catch { cleanupFailed = true; }
  if (cleanupFailed) {
    captureStatus = "failed";
    causeCode = "capture_cleanup_failed";
  }
  return responseFor(request, captureStatus, causeCode, startedAt, causeCode ?? undefined, {
    finalHostname,
    redirectChain,
  }, consentUiCapture);
}

export async function handlePublicAuditCaptureLineV1(
  line: string,
  proxyUrl: string | undefined,
  launch?: PublicAuditCaptureLauncherV1,
  onNetworkFailure?: BrowserNetworkFailureListener,
): Promise<string> {
  if (Buffer.byteLength(line, "utf8") > PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1) {
    throw new Error("public_audit_capture_request_too_large");
  }
  let input: unknown;
  try { input = JSON.parse(line) as unknown; } catch { throw new Error("public_audit_capture_request_invalid"); }
  const request = parsePublicAuditCaptureRequestV1(input);
  const response = await runPublicAuditCaptureV1(request, proxyUrl, launch, undefined, onNetworkFailure);
  return serializePublicAuditCaptureResponseV1(response, request);
}

function responseFor(
  request: PublicAuditCaptureRequestV1,
  captureStatus: PublicAuditCaptureResponseV1["captureStatus"],
  causeCode: string | null,
  startedAt: Date,
  stageCause: string | undefined,
  navigation: { finalHostname: string; redirectChain: PublicAuditRunV1["redirectChain"] },
  consentUiCapture: PublicAuditConsentUiWireV1,
): PublicAuditCaptureResponseV1 {
  const completedAt = new Date(Math.max(startedAt.getTime(), Date.now()));
  const failed = captureStatus === "failed";
  const incomplete = captureStatus === "incomplete";
  const consentCause = consentUiCapture.status === "complete" ? "consent_interpretation_not_run"
    : consentUiCapture.status === "incomplete" ? "consent_ui_capture_incomplete" : "consent_ui_capture_failed";
  const run: PublicAuditRunV1 = {
    policyVersion: PUBLIC_AUDIT_RUN_VERSION,
    runId: request.requestId,
    hostname: request.hostname,
    finalHostname: navigation.finalHostname,
    profileVersion: PROFILE_VERSION,
    deterministicRulesVersion: RULES_VERSION,
    lunaModelVersion: null,
    startedAt: startedAt.toISOString(),
    completedAt: completedAt.toISOString(),
    status: failed ? "failed" : "incomplete",
    redirectChain: navigation.redirectChain,
    stages: [
      { stage: "target_resolution", state: "skipped", causeCode: "not_run" },
      { stage: "navigation", state: failed ? "failed" : incomplete ? "incomplete" : "complete",
        ...(failed || incomplete ? { causeCode: stageCause ?? "capture_navigation_failed" } : {}) },
      { stage: "capture", state: failed ? "failed" : incomplete ? "incomplete" : "complete",
        ...(failed || incomplete ? { causeCode: stageCause ?? "capture_navigation_failed" } : {}) },
      { stage: "consent", state: "incomplete", causeCode: consentCause },
      { stage: "deterministic_checks", state: "skipped", causeCode: "not_run" },
      { stage: "luna_analysis", state: "skipped", causeCode: "not_run" },
      { stage: "persistence", state: "skipped", causeCode: "not_run" },
    ],
    consentStates: {
      before_consent: "observed", rejected: "unavailable", accepted: "unavailable", withdrawn: "unavailable",
    },
    sources: [],
    observations: [],
    coverage: {
      observedControlIds: [],
      unobserved: [{ controlId: "DS-CONSENT-01", stage: "consent", causeCode: consentCause }],
      essentialObservationStatus: failed ? "failed" : "incomplete",
    },
  };
  return {
    protocolVersion: 1,
    requestId: request.requestId,
    hostname: request.hostname,
    captureStatus,
    causeCode: failed && !causeCode ? "capture_navigation_failed" : causeCode,
    run,
    consentUiCapture,
  };
}

function emptyConsentCapture(
  status: "failed" | "incomplete",
  causeCode: "capture_protocol_failed" | "capture_budget_exceeded",
): PublicAuditConsentUiWireV1 {
  return { status, causeCode, phase: "before_consent", viewport: null, screenshotBase64: null, nodes: [] };
}
