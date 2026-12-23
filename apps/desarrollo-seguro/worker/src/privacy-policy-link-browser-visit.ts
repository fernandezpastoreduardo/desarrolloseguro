import type { Browser } from "playwright";
import type { FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { PrivacyRequestTimeline } from "./privacy-request-timeline.js";
import {
  capturePolicyLinkStateSnapshot,
} from "./privacy-browser-state-snapshot.js";
import {
  installRequestGate,
  type PrivacyBrowserRequestLedger,
} from "./privacy-browser-request-recorder.js";
import {
  verifyFirstEntryPolicyDocument,
  type FirstEntryPolicyLinkDiscovery,
} from "./privacy-first-entry-policy-link.js";
import { selectFirstEntryPolicyLink } from "./privacy-observation-result-policy.js";

const NAVIGATION_TIMEOUT_MS = 15_000;
const CONSENT_SETTLE_MS = 1_000;
const ACTION_TIMEOUT_MS = 5_000;

export const UNKNOWN_POLICY_LINK_VISIT: FirstEntryPolicyLinkVisit = {
  status: "unknown",
  link: null,
  documentAccess: "unknown",
  navigationStartedAtMs: null,
  beforeNavigation: null,
  afterNavigation: null,
};

export async function runPolicyLinkVisit(
  browser: Browser,
  initial: { firstEntryPolicyLinks: FirstEntryPolicyLinkDiscovery },
  gate: PrivacyBrowserRequestGate,
  ledger: PrivacyBrowserRequestLedger,
  signal?: AbortSignal,
  trackerCapture?: boolean,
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
    const timeline = new PrivacyRequestTimeline({ trackerCapture });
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
