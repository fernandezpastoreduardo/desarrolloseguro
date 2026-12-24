import { describe, expect, it } from "vitest";
import { getObservedPublicServices } from "./privacy-observed-services.js";
import {
  cookieCorroboratingHosts,
  isCleanText,
  isSafeHostname,
  matchCookie,
  normalizeObservationHostname,
  thirdPartyHosts,
} from "./privacy-observation-matching.js";
import { projectCookieAuditEvidence, projectPublicPrivacyEvidence } from "./privacy-evidence-projection.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

function flow(overrides: Partial<PrivacyBrowserFlowObservation> = {}): PrivacyBrowserFlowObservation {
  return {
    status: "evaluated", pageLoaded: true, consentPromptDetected: true, rejectCandidatesEvaluated: 1,
    acceptVisibleAtFirstLayer: true, rejectVisibleAtFirstLayer: true,
    actionsToAccept: 1, actionsToReject: 1, preferenceWriteAllowed: true,
    rejectionPersistedAfterReload: true, signalHostsAfterChoice: [], completedHostsAfterChoice: [],
    cookiesAfterChoice: [], storageKeysAfterChoice: [], cookieReadComplete: true, storageReadComplete: true,
    firstEntryPolicyLinks: { status: "unknown", consentComponentDetected: null, consentComponentLink: null, consentComponentDocumentAccess: "unknown", footerLink: null, footerLinkDocumentAccess: "unknown" },
    phaseEvidence: { beforeChoice: null, choiceActionAtMs: null, afterChoice: null, reloadStartedAtMs: null,
      afterReload: null, rejectionChoiceStateAfterReload: "unknown", rejectionChoiceEvidence: null,
      networkRequests: [], networkRequestsComplete: true },
    ...overrides,
  };
}

function observation(overrides: Partial<PrivacyBrowserObservation> = {}): PrivacyBrowserObservation {
  return {
    protocolVersion: 1, requestId: "947dd0c9-564c-4a30-8ce3-efb4ecae9136", hostname: "talentoypersonas.com",
    status: "complete", context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    initial: flow(), policyLinkVisit: { status: "not_applicable", link: null, documentAccess: "not_checked", navigationStartedAtMs: null, beforeNavigation: null, afterNavigation: null },
    accept: flow(), reject: flow(), vendorControlCoverage: "not_applicable", vendorControlCount: 0, vendorControls: [],
    requestCount: 1, blockedRequestCount: 0, requestBudgetExceeded: false, thirdPartyRequestHosts: [], receivedBytes: null,
    bannerDetected: true, candidatesEvaluated: 1,
    ...overrides,
  };
}

describe("privacy observation matchers", () => {
  it("matches known cookies and normalizes safe hostnames without control characters", () => {
    expect(matchCookie("_ga", ".talentoypersonas.com", ["region1.google-analytics.com"]).map(({ ruleId }) => ruleId))
      .toContain("google-analytics-cookie-ga-v1");
    expect(normalizeObservationHostname(".REGION1.GOOGLE-ANALYTICS.COM.")).toBe("region1.google-analytics.com");
    expect(isSafeHostname(".region1.google-analytics.com.")).toBe(true);
    expect(isSafeHostname("region1.google-analytics.com\n.evil")).toBe(false);
    expect(isCleanText("cookie_name")).toBe(true);
    expect(isCleanText("cookie\nname")).toBe(false);
  });

  it("rejects malformed DNS hostnames: empty labels, hyphen edges and labels over 63 characters", () => {
    for (const hostname of [
      "a..b.example.com",
      "-leading.example.com",
      "trailing-.example.com",
      "ok.-leading.example.com",
      `${"a".repeat(64)}.example.com`,
    ]) {
      expect(isSafeHostname(hostname), hostname).toBe(false);
    }
  });

  it("accepts valid hostnames: punycode, numeric labels, subdomains, exactly 63-character labels and dot edges", () => {
    for (const hostname of [
      "xn--maana-pta.es",
      "sub.region1.google-analytics.com",
      "123.example.com",
      "1.2.3.4",
      `${"a".repeat(63)}.example.com`,
      "EXAMPLE.COM",
      ".example.com.",
    ]) {
      expect(isSafeHostname(hostname), hostname).toBe(true);
    }
  });

  it("deduplicates corroborating hosts and keeps only third-party observations", () => {
    const observedFlow = flow({
      completedHostsAfterChoice: ["cdn.example.net", "cdn.example.net"],
      phaseEvidence: {
        ...flow().phaseEvidence,
        networkRequests: [
          { phaseAtStart: "before_choice", responsePhase: null, responseAtMs: null, phaseAtCompletion: null, startedAtMs: 1, completedAtMs: null, url: "https://blocked.example.net/x", hostname: "blocked.example.net", method: "GET", resourceType: "script", responseStatus: null, blockedByAudit: true, failed: true, sentCookieNames: [], receivedCookieNames: [] },
          { phaseAtStart: "after_policy_link", responsePhase: null, responseAtMs: null, phaseAtCompletion: null, startedAtMs: 2, completedAtMs: null, url: "https://excluded.example.net/x", hostname: "excluded.example.net", method: "GET", resourceType: "script", responseStatus: null, blockedByAudit: true, failed: true, sentCookieNames: [], receivedCookieNames: [] },
        ],
      },
    });
    expect(cookieCorroboratingHosts(observedFlow)).toEqual(["cdn.example.net", "blocked.example.net"]);
    expect(thirdPartyHosts("talentoypersonas.com", ["talentoypersonas.com", "cdn.example.net", "cdn.example.net"]))
      .toEqual(["cdn.example.net"]);
  });
});

describe("privacy evidence projections", () => {
  it("projects deduplicated and sorted public cookie, provider and domain evidence", () => {
    const input = observation({
      initial: flow({
        completedHostsAfterChoice: ["www.google-analytics.com", "cdn.example.net"],
        signalHostsAfterChoice: ["cdn.example.net"],
        cookiesAfterChoice: [
          { name: "z_cookie", domain: ".other.example", secure: true, httpOnly: false },
          { name: "a_cookie", domain: ".other.example", secure: true, httpOnly: false },
          { name: "a_cookie", domain: ".other.example", secure: true, httpOnly: false },
        ],
      }),
      vendorControls: [{
        provider: "Visible Vendor", status: "evaluated", declaredLegitimateInterest: null, toggleCount: 1,
        actionsToDisable: 1, disabled: true, persistedDisabled: true,
        signalHostsAfterDisable: ["vendor.example.org"], completedHostsAfterDisable: [],
        cookiesAfterDisable: [{ name: "vendor_cookie", domain: ".vendor.example.org" }],
      }],
    });

    expect(projectPublicPrivacyEvidence(input)).toEqual({
      cookieNames: ["a_cookie", "vendor_cookie", "z_cookie"],
      providers: ["Google Analytics", "Visible Vendor"],
      domains: ["cdn.example.net", "other.example", "vendor.example.org", "www.google-analytics.com"],
    });
  });

  it("caps public evidence lists at fifteen entries in deterministic order", () => {
    const input = observation({
      initial: flow({
        cookiesAfterChoice: Array.from({ length: 20 }, (_, index) => ({
          name: `cookie_${String(index).padStart(2, "0")}`,
          domain: `.host-${String(index).padStart(2, "0")}.example.net`,
          secure: true,
          httpOnly: false,
        })),
      }),
    });
    const evidence = projectPublicPrivacyEvidence(input);
    expect(evidence.cookieNames).toHaveLength(15);
    expect(evidence.domains).toHaveLength(15);
    expect(evidence.cookieNames).toEqual([...evidence.cookieNames].sort((a, b) => a.localeCompare(b, "en-US")));
    expect(evidence.domains).toEqual([...evidence.domains].sort((a, b) => a.localeCompare(b, "en-US")));
  });

  it("projects complete and incomplete cookie snapshots across all user-choice phases", () => {
    const input = observation({
      initial: flow({
        phaseEvidence: {
          ...flow().phaseEvidence,
          beforeChoice: {
            capturedAtMs: 10, cookies: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
            storageKeys: [], cookieReadComplete: true, storageReadComplete: true,
          },
        },
      }),
      accept: flow({
        phaseEvidence: {
          ...flow().phaseEvidence,
          afterChoice: { capturedAtMs: 20, cookies: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }], storageKeys: [], cookieReadComplete: false, storageReadComplete: true },
        },
      }),
    });

    const audit = projectCookieAuditEvidence(input);
    expect(audit.initial).toMatchObject({ complete: true, cookieCount: 1, matchedCookieCount: 1 });
    expect(audit.accept).toMatchObject({ status: "evaluated", afterChoice: { complete: false, cookieCount: null } });
    expect(audit.reject).toMatchObject({ status: "unknown", beforeChoice: null, afterChoice: null, afterReload: null });
    expect(audit.catalog).toMatchObject([{ ruleId: "google-analytics-cookie-ga-v1", provider: "Google Analytics" }]);
  });

  it("caps the cookie rule catalog at twenty distinct entries", () => {
    const hosts = [
      "google-analytics.com", "clarity.ms", "fullstory.com", "googleadservices.com",
      "facebook.com", "analytics.tiktok.com", "linkedin.com", "matomo.cloud",
      "didomi.io", "cookielaw.org",
    ];
    const names = [
      "_ga", "_clck", "_clsk", "fs_uid", "fs_cid", "fs_lua", "_gcl_conversion",
      "_gac_referral", "_fbp", "_fbc", "_ttp", "ttcsid_session", "li_gc", "lidc",
      "UserMatchHistory", "_pk_id.1.abc", "_pk_ses.1.abc", "_pk_ref.1.abc",
      "_pk_hsr.1.abc", "didomi_token", "didomi_dcs", "euconsent-v2",
      "OptanonConsent", "OptanonAlertBoxClosed",
    ];
    const input = observation({
      initial: flow({
        phaseEvidence: {
          ...flow().phaseEvidence,
          beforeChoice: {
            capturedAtMs: 30,
            cookies: names.map((name) => ({ name, domain: ".talentoypersonas.com", secure: true, httpOnly: false })),
            storageKeys: [], cookieReadComplete: true, storageReadComplete: true,
          },
          networkRequests: hosts.map((hostname, index) => ({
            phaseAtStart: "before_choice" as const, responsePhase: null, responseAtMs: null, phaseAtCompletion: null,
            startedAtMs: index + 1, completedAtMs: index + 2, url: `https://${hostname}/`, hostname,
            method: "GET", resourceType: "script", responseStatus: 200, blockedByAudit: false,
            failed: false, sentCookieNames: [], receivedCookieNames: [],
          })),
        },
      }),
    });

    const audit = projectCookieAuditEvidence(input);
    expect(audit.catalog).toHaveLength(20);
    expect(new Set(audit.catalog.map(({ ruleId }) => ruleId)).size).toBe(20);
  });
});

describe("observed public services projection", () => {
  it("keeps confirmed provider identities and anonymous observed destinations", () => {
    expect(getObservedPublicServices(observation({
      initial: flow({
        completedHostsAfterChoice: ["www.google-analytics.com", "talentoypersonas.com", "unknown-destination.net"],
        cookiesAfterChoice: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
      }),
    }))).toEqual([
      { providerId: "google-analytics", domain: "www.google-analytics.com" },
      expect.objectContaining({ domain: "unknown-destination.net" }),
    ]);
  });

  it("drops malformed observed hostnames from public services and public evidence", () => {
    const input = observation({
      initial: flow({
        completedHostsAfterChoice: ["a..b.example.net", "valid.example.net"],
        cookiesAfterChoice: [{ name: "_x", domain: `.${"a".repeat(64)}.example.net`, secure: true, httpOnly: false }],
      }),
    });
    expect(getObservedPublicServices(input)).toEqual([{ providerId: expect.any(String), domain: "valid.example.net" }]);
    expect(projectPublicPrivacyEvidence(input).domains).toEqual(["valid.example.net"]);
  });

  it("caps each provider at eight domains and the total inventory at thirty entries", () => {
    const destinations = [
      ...Array.from({ length: 10 }, (_, index) => `region-${String(index).padStart(2, "0")}.google-analytics.com`),
      ...Array.from({ length: 40 }, (_, index) => `destination-${String(index).padStart(2, "0")}.example.net`),
    ];
    const result = getObservedPublicServices(observation({
      initial: flow({ completedHostsAfterChoice: destinations }),
    }));
    expect(result).toHaveLength(30);
    const counts = new Map<string, number>();
    for (const service of result) counts.set(service.providerId, (counts.get(service.providerId) ?? 0) + 1);
    expect([...counts.values()].every((count) => count <= 8)).toBe(true);
    expect(counts.get("google-analytics")).toBe(8);
    expect(getObservedPublicServices(observation({
      initial: flow({ completedHostsAfterChoice: destinations }),
    }))).toEqual(result);
  });
});
