import type { FirstEntryPolicyLink, FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import type {
  PrivacyBrowserFlowObservation,
  PrivacyBrowserObservation,
  PrivacyVendorControlCheck,
} from "./privacy-browser-observer.js";
import type { FirstEntryPolicyLinkDiscovery } from "./privacy-first-entry-policy-link.js";
import type { VendorToggle } from "./privacy-consent-controls.js";

export type PrivacyVendorControlDiscovery = {
  status: PrivacyBrowserObservation["vendorControlCoverage"];
  visibleCount: number;
  candidates: VendorToggle[];
};

export function selectFirstEntryPolicyLink(
  discovery: FirstEntryPolicyLinkDiscovery,
): FirstEntryPolicyLink | null {
  if (discovery.consentComponentDetected === true) return discovery.consentComponentLink;
  return discovery.informationNoticeLink ?? discovery.footerLink;
}

export function applyPolicyLinkDocumentAccess(
  initial: PrivacyBrowserFlowObservation,
  visit: FirstEntryPolicyLinkVisit,
): PrivacyBrowserFlowObservation {
  const links = initial.firstEntryPolicyLinks;
  const access = visit.documentAccess;
  return {
    ...initial,
    firstEntryPolicyLinks: {
      ...links,
      ...(links.consentComponentDetected === true
        ? { consentComponentDocumentAccess: access }
        : links.informationNoticeLink
          ? { informationNoticeDocumentAccess: access }
          : { footerLinkDocumentAccess: access }),
    },
  };
}

export function unknownVendorControlCheck(candidate: VendorToggle): PrivacyVendorControlCheck {
  return {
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
}

export function resolveVendorControlCoverage(
  discovery: PrivacyVendorControlDiscovery,
  checks: readonly PrivacyVendorControlCheck[],
): PrivacyBrowserObservation["vendorControlCoverage"] {
  if (discovery.status === "not_applicable") return "not_applicable";
  if (discovery.status === "unknown") return "unknown";
  if (discovery.status === "partial" || checks.length !== discovery.candidates.length ||
      checks.some(({ status }) => status !== "evaluated")) return "partial";
  return "complete";
}
