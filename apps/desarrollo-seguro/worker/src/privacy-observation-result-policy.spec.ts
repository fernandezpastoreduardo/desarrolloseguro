import { describe, expect, it } from "vitest";
import type { FirstEntryPolicyLinkVisit } from "@desarrolloseguro/core";
import type { PrivacyBrowserFlowObservation, PrivacyVendorControlCheck } from "./privacy-browser-observer.js";
import type { FirstEntryPolicyLinkDiscovery } from "./privacy-first-entry-policy-link.js";
import type { VendorToggle } from "./privacy-consent-controls.js";
import {
  applyPolicyLinkDocumentAccess,
  resolveVendorControlCoverage,
  selectFirstEntryPolicyLink,
  unknownVendorControlCheck,
  type PrivacyVendorControlDiscovery,
} from "./privacy-observation-result-policy.js";

describe("privacy observation result policy", () => {
  describe("selectFirstEntryPolicyLink", () => {
    it("selects the consent component link whenever a consent component was detected", () => {
      const consent = policyLink("/consent-privacy");
      const discovery = policyDiscovery({
        consentComponentDetected: true,
        consentComponentLink: consent,
        informationNoticeLink: policyLink("/privacy-notice"),
        footerLink: policyLink("/privacy-footer"),
      });

      expect(selectFirstEntryPolicyLink(discovery)).toBe(consent);
    });

    it("does not fall back when a detected consent component has no link", () => {
      const discovery = policyDiscovery({
        consentComponentDetected: true,
        consentComponentLink: null,
        informationNoticeLink: policyLink("/privacy-notice"),
        footerLink: policyLink("/privacy-footer"),
      });

      expect(selectFirstEntryPolicyLink(discovery)).toBeNull();
    });

    it.each([false, null])("prefers an information notice to the footer when detection is %s", (detected) => {
      const notice = policyLink("/privacy-notice");
      const discovery = policyDiscovery({
        consentComponentDetected: detected,
        consentComponentLink: policyLink("/consent-privacy"),
        informationNoticeLink: notice,
        footerLink: policyLink("/privacy-footer"),
      });

      expect(selectFirstEntryPolicyLink(discovery)).toBe(notice);
    });

    it("uses the footer when no higher-priority link exists", () => {
      const footer = policyLink("/privacy-footer");
      expect(selectFirstEntryPolicyLink(policyDiscovery({
        consentComponentDetected: false,
        consentComponentLink: null,
        informationNoticeLink: null,
        footerLink: footer,
      }))).toBe(footer);
    });

    it("returns null when no policy link is available", () => {
      expect(selectFirstEntryPolicyLink(policyDiscovery({
        consentComponentDetected: false,
        consentComponentLink: null,
        informationNoticeLink: null,
        footerLink: null,
      }))).toBeNull();
    });
  });

  describe("applyPolicyLinkDocumentAccess", () => {
    it("records access on the selected consent link while preserving other observation data", () => {
      const initial = flow({
        consentComponentDetected: true,
        consentComponentDocumentAccess: "unknown",
        informationNoticeDocumentAccess: "not_checked",
        footerLinkDocumentAccess: "not_checked",
      });
      const visit = policyVisit("accessible");

      const result = applyPolicyLinkDocumentAccess(initial, visit);

      expect(result.firstEntryPolicyLinks).toMatchObject({
        consentComponentDocumentAccess: "accessible",
        informationNoticeDocumentAccess: "not_checked",
        footerLinkDocumentAccess: "not_checked",
      });
      expect(result).toEqual({ ...initial, firstEntryPolicyLinks: result.firstEntryPolicyLinks });
      expect(initial.firstEntryPolicyLinks.consentComponentDocumentAccess).toBe("unknown");
    });

    it("records access on the information notice when no consent component was detected", () => {
      const initial = flow({
        consentComponentDetected: false,
        informationNoticeLink: policyLink("/privacy-notice"),
        informationNoticeDocumentAccess: "unknown",
        footerLinkDocumentAccess: "not_checked",
      });

      expect(applyPolicyLinkDocumentAccess(initial, policyVisit("unavailable")).firstEntryPolicyLinks)
        .toMatchObject({ informationNoticeDocumentAccess: "unavailable", footerLinkDocumentAccess: "not_checked" });
    });

    it("records access on the footer only when no consent or notice link was selected", () => {
      const initial = flow({
        consentComponentDetected: null,
        informationNoticeLink: null,
        informationNoticeDocumentAccess: "unknown",
        footerLinkDocumentAccess: "not_checked",
      });

      expect(applyPolicyLinkDocumentAccess(initial, policyVisit("unknown")).firstEntryPolicyLinks)
        .toMatchObject({ informationNoticeDocumentAccess: "unknown", footerLinkDocumentAccess: "unknown" });
    });
  });

  describe("unknownVendorControlCheck", () => {
    it("preserves candidate metadata and returns unknown state with empty observations", () => {
      const candidate: VendorToggle = {
        provider: "Example Analytics",
        indices: [1, 3],
        count: 2,
        enabled: true,
        declaredLegitimateInterest: false,
      };

      const result = unknownVendorControlCheck(candidate);

      expect(result).toEqual({
        provider: "Example Analytics",
        status: "unknown",
        declaredLegitimateInterest: false,
        toggleCount: 2,
        actionsToDisable: null,
        disabled: null,
        persistedDisabled: null,
        signalHostsAfterDisable: [],
        completedHostsAfterDisable: [],
        cookiesAfterDisable: [],
      });
      expect(result.signalHostsAfterDisable).not.toBe(unknownVendorControlCheck(candidate).signalHostsAfterDisable);
    });
  });

  describe("resolveVendorControlCoverage", () => {
    it("gives not_applicable precedence over missing or unknown candidate checks", () => {
      expect(resolveVendorControlCoverage(discovery("not_applicable", [toggle()]), [vendorCheck("unknown")]))
        .toBe("not_applicable");
    });

    it("gives unknown discovery precedence over candidate and check counts", () => {
      expect(resolveVendorControlCoverage(discovery("unknown", [toggle()]), []))
        .toBe("unknown");
    });

    it("returns partial for partial discovery even when every discovered toggle was evaluated", () => {
      expect(resolveVendorControlCoverage(discovery("partial", [toggle()]), [vendorCheck("evaluated")]))
        .toBe("partial");
    });

    it("returns partial when the number of checks differs from the discovered candidates", () => {
      expect(resolveVendorControlCoverage(discovery("complete", [toggle(), toggle()]), [vendorCheck("evaluated")]))
        .toBe("partial");
    });

    it("returns partial if any candidate check is unknown", () => {
      expect(resolveVendorControlCoverage(
        discovery("complete", [toggle(), toggle()]),
        [vendorCheck("evaluated"), vendorCheck("unknown")],
      )).toBe("partial");
    });

    it("returns complete when every candidate has an evaluated result", () => {
      expect(resolveVendorControlCoverage(
        discovery("complete", [toggle(), toggle()]),
        [vendorCheck("evaluated"), vendorCheck("evaluated")],
      )).toBe("complete");
    });

    it("allows complete coverage for an empty complete discovery", () => {
      expect(resolveVendorControlCoverage(discovery("complete", []), [])).toBe("complete");
    });
  });
});

function policyLink(path: string) {
  return { hostname: "example.com", path, kind: "privacy" } as const;
}

function policyDiscovery(overrides: Partial<FirstEntryPolicyLinkDiscovery>): FirstEntryPolicyLinkDiscovery {
  return {
    status: "evaluated",
    consentComponentDetected: null,
    consentComponentLink: null,
    consentComponentDocumentAccess: "not_checked",
    informationNoticeLink: null,
    informationNoticeDocumentAccess: "not_checked",
    footerLink: null,
    footerLinkDocumentAccess: "not_checked",
    ...overrides,
  };
}

function flow(links: Partial<FirstEntryPolicyLinkDiscovery>): PrivacyBrowserFlowObservation {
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
    rejectionPersistedAfterReload: false,
    signalHostsAfterChoice: [],
    completedHostsAfterChoice: [],
    cookiesAfterChoice: [],
    storageKeysAfterChoice: [],
    cookieReadComplete: true,
    storageReadComplete: true,
    firstEntryPolicyLinks: policyDiscovery(links),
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
}

function policyVisit(documentAccess: FirstEntryPolicyLinkVisit["documentAccess"]): FirstEntryPolicyLinkVisit {
  return {
    status: "evaluated",
    link: policyLink("/privacy"),
    documentAccess,
    navigationStartedAtMs: 42,
    beforeNavigation: null,
    afterNavigation: null,
  };
}

function toggle(): VendorToggle {
  return { provider: "Example Analytics", indices: [0], count: 1, enabled: false, declaredLegitimateInterest: null };
}

function discovery(
  status: PrivacyVendorControlDiscovery["status"],
  candidates: VendorToggle[],
): PrivacyVendorControlDiscovery {
  return { status, visibleCount: candidates.length, candidates };
}

function vendorCheck(status: PrivacyVendorControlCheck["status"]): PrivacyVendorControlCheck {
  return {
    provider: "Example Analytics",
    status,
    declaredLegitimateInterest: null,
    toggleCount: 1,
    actionsToDisable: null,
    disabled: null,
    persistedDisabled: null,
    signalHostsAfterDisable: [],
    completedHostsAfterDisable: [],
    cookiesAfterDisable: [],
  };
}
