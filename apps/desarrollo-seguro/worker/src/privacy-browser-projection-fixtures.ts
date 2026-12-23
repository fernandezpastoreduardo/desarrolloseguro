import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

export function projectionFlow(
  overrides: Partial<PrivacyBrowserFlowObservation> = {},
): PrivacyBrowserFlowObservation {
  return {
    status: "evaluated",
    pageLoaded: true,
    consentPromptDetected: true,
    rejectCandidatesEvaluated: 1,
    acceptVisibleAtFirstLayer: true,
    rejectVisibleAtFirstLayer: true,
    actionsToAccept: 1,
    actionsToReject: 1,
    preferenceWriteAllowed: true,
    rejectionPersistedAfterReload: true,
    signalHostsAfterChoice: [],
    completedHostsAfterChoice: [],
    cookiesAfterChoice: [],
    storageKeysAfterChoice: [],
    cookieReadComplete: true,
    storageReadComplete: true,
    firstEntryPolicyLinks: {
      status: "unknown",
      consentComponentDetected: null,
      consentComponentLink: null,
      consentComponentDocumentAccess: "unknown",
      informationNoticeLink: null,
      informationNoticeDocumentAccess: "unknown",
      footerLink: null,
      footerLinkDocumentAccess: "unknown",
    },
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
    ...overrides,
  };
}

export function projectionObservation(
  overrides: Partial<PrivacyBrowserObservation> = {},
): PrivacyBrowserObservation {
  return {
    protocolVersion: 1,
    requestId: "947dd0c9-564c-4a30-8ce3-efb4ecae9136",
    hostname: "talentoypersonas.com",
    status: "complete",
    context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    initial: projectionFlow(),
    policyLinkVisit: {
      status: "not_applicable", link: null, documentAccess: "not_checked",
      navigationStartedAtMs: null, beforeNavigation: null, afterNavigation: null,
    },
    accept: projectionFlow(),
    reject: projectionFlow(),
    vendorControlCoverage: "not_applicable",
    vendorControlCount: 0,
    vendorControls: [],
    requestCount: 1,
    blockedRequestCount: 0,
    requestBudgetExceeded: false,
    thirdPartyRequestHosts: [],
    receivedBytes: null,
    bannerDetected: true,
    candidatesEvaluated: 1,
    ...overrides,
  };
}

export function projectionCheck(controlId: string): ScanCheck {
  return {
    controlId,
    status: "unknown",
    required: true,
    severity: "medium",
    observedAt: new Date("2026-12-01T00:00:00.000Z"),
    targetPath: "/careers?source=lab",
    method: "GET",
    summary: "before",
    limitation: "before limitation",
    evidence: { inspected: true, responseTimeMs: 700, responseBytes: 45_000, preserved: "value" },
  };
}
