import { describe, expect, it } from "vitest";
import { assessPrivacyObservation, getObservedPublicServices } from "./privacy-assessment-builder.js";
import { identifyUnattributedProviderDestination } from "./provider-destination-identity.js";
import { mergePrivacyBrowserChecks } from "./privacy-public-browser-evidence.js";
import type { PrivacyBrowserFlowObservation, PrivacyBrowserObservation } from "./privacy-browser-observer.js";

function flow(overrides: Partial<PrivacyBrowserFlowObservation> = {}): PrivacyBrowserFlowObservation {
  const defaultCookieSnapshot = {
    capturedAtMs: 1, cookies: overrides.cookiesAfterChoice ?? [], storageKeys: [],
    cookieReadComplete: overrides.cookieReadComplete ?? true, storageReadComplete: overrides.storageReadComplete ?? true,
  };
  const base: PrivacyBrowserFlowObservation = {
    status: "evaluated", pageLoaded: true, consentPromptDetected: false, rejectCandidatesEvaluated: 0,
    acceptVisibleAtFirstLayer: false, rejectVisibleAtFirstLayer: false,
    actionsToAccept: 0, actionsToReject: 0, preferenceWriteAllowed: false,
    rejectionPersistedAfterReload: null, signalHostsAfterChoice: [], completedHostsAfterChoice: [],
    cookiesAfterChoice: [], storageKeysAfterChoice: [], cookieReadComplete: true, storageReadComplete: true,
    firstEntryPolicyLinks: { status: "unknown", consentComponentDetected: null, consentComponentLink: null, consentComponentDocumentAccess: "unknown", footerLink: null, footerLinkDocumentAccess: "unknown" },
    phaseEvidence: { beforeChoice: defaultCookieSnapshot, choiceActionAtMs: null, afterChoice: defaultCookieSnapshot, reloadStartedAtMs: null,
      afterReload: null, rejectionChoiceStateAfterReload: "unknown", rejectionChoiceEvidence: null,
      networkRequests: [], networkRequestsComplete: true },
  };
  return {
    ...base,
    ...overrides,
    phaseEvidence: {
      ...base.phaseEvidence,
      ...overrides.phaseEvidence,
      beforeChoice: overrides.phaseEvidence && "beforeChoice" in overrides.phaseEvidence
        ? overrides.phaseEvidence.beforeChoice ?? null
        : base.phaseEvidence.beforeChoice,
    },
  };
}

function observation(overrides: Partial<PrivacyBrowserObservation> = {}): PrivacyBrowserObservation {
  return {
    protocolVersion: 1, requestId: "947dd0c9-564c-4a30-8ce3-efb4ecae9136", hostname: "grumphya.com",
    status: "complete", context: { browser: "Chromium", locale: "es-ES", timezone: "Europe/Madrid", viewport: "desktop-1365x768" },
    initial: flow(), policyLinkVisit: { status: "not_applicable", link: null, documentAccess: "not_checked", navigationStartedAtMs: null, beforeNavigation: null, afterNavigation: null },
    accept: flow(), reject: flow(), requestCount: 1, blockedRequestCount: 0,
    vendorControlCoverage: "not_applicable", vendorControlCount: 0, vendorControls: [],
    requestBudgetExceeded: false, thirdPartyRequestHosts: [], receivedBytes: null,
    bannerDetected: false, candidatesEvaluated: 0,
    ...overrides,
  };
}

describe("assessPrivacyObservation", () => {
  it("evaluates the first-visit cookie check when cookie capture is complete despite incomplete storage inspection", () => {
    const initial = flow({
      status: "unknown",
      storageReadComplete: false,
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: {
          capturedAtMs: 20,
          cookies: [],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: false,
        },
      },
    });

    const result = assessPrivacyObservation(observation({ initial }));

    expect(result.criteria[0]).toMatchObject({ status: "evaluated", confirmedFindings: 0, unknownFindings: 0 });
    expect(result.evidence.cookieAudit?.initial).toMatchObject({ complete: true, cookieCount: 0 });
  });

  it("keeps cookies that appear only after acceptance out of the first-visit criterion", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ consentPromptDetected: true }),
      accept: flow({ consentPromptDetected: true, cookiesAfterChoice: [
        { name: "_ga", domain: ".grumphya.com", secure: true, httpOnly: false },
      ] }),
      reject: flow({ consentPromptDetected: true }),
    }));

    expect(result.criteria[0]).toMatchObject({ status: "evaluated", confirmedFindings: 0, awarded: 30 });
    expect(result.evidence.cookieAudit?.initial).toMatchObject({ complete: true, cookieCount: 0 });
    expect(result.evidence.cookieAudit?.accept.afterChoice).toMatchObject({ complete: true, cookieCount: 1 });
  });

  it("projects an informational acknowledgement as a distinct cookie phase", () => {
    const informationNoticeAcknowledgement = flow({
      consentPromptDetected: false,
      status: "unknown",
      storageReadComplete: false,
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: { capturedAtMs: 10, cookies: [], storageKeys: [], cookieReadComplete: true, storageReadComplete: false },
        choiceActionAtMs: 20,
        afterChoice: { capturedAtMs: 30, cookies: [{ name: "_ga", domain: "google-analytics.com", secure: true, httpOnly: false }], storageKeys: [], cookieReadComplete: true, storageReadComplete: false },
        reloadStartedAtMs: 40,
        afterReload: { capturedAtMs: 50, cookies: [{ name: "_ga", domain: "google-analytics.com", secure: true, httpOnly: false }], storageKeys: [], cookieReadComplete: true, storageReadComplete: false },
      },
    });

    const result = assessPrivacyObservation(observation({ informationNoticeAcknowledgement }));

    expect(result.evidence.cookieAudit?.informationNoticeAcknowledgement).toMatchObject({
      status: "evaluated",
      beforeChoice: { complete: true, cookieCount: 0 },
      afterChoice: { complete: true, cookieCount: 1, cookies: [{ name: "_ga" }] },
      afterReload: { complete: true, cookieCount: 1, cookies: [{ name: "_ga" }] },
    });
  });

  it("uses a same-flow auditor-blocked Google Analytics request to corroborate a visible first-party cookie", () => {
    const initial = flow({
      signalHostsAfterChoice: ["region1.google-analytics.com"],
      cookiesAfterChoice: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: {
          capturedAtMs: 100,
          cookies: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: true,
        },
        networkRequests: [{
          phaseAtStart: "before_choice", responsePhase: null, responseAtMs: null, phaseAtCompletion: null,
          startedAtMs: 50, completedAtMs: null, url: "https://region1.google-analytics.com/g/collect",
          hostname: "region1.google-analytics.com", method: "POST", resourceType: "fetch", responseStatus: null,
          blockedByAudit: true, failed: true, sentCookieNames: [], receivedCookieNames: [],
        }],
      },
    });
    const result = assessPrivacyObservation(observation({ hostname: "talentoypersonas.com", initial }));
    expect(result.score).toBeLessThan(100);
    expect(result.criteria[0]).toMatchObject({ status: "evaluated", confirmedFindings: 1 });
    expect(result.evidence.cookieAudit).toMatchObject({
      initial: { complete: true, cookieCount: 1, matchedCookieCount: 1, cookies: [{ name: "_ga", ruleIds: ["google-analytics-cookie-ga-v1"] }] },
      catalog: [{ ruleId: "google-analytics-cookie-ga-v1", provider: "Google Analytics", category: "analytics", classification: "confirmed" }],
    });
  });

  it("retains observed cookie names and domains when no catalog rule matches", () => {
    const cookies = [
      { name: "session_marker", domain: ".sample.example.net", secure: true, httpOnly: true },
      { name: "consent_state", domain: ".sample.example.net", secure: true, httpOnly: false },
    ];
    const initial = flow({
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: {
          capturedAtMs: 20,
          cookies,
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: true,
        },
      },
    });

    const result = assessPrivacyObservation(observation({ hostname: "sample.example.net", initial }));

    expect(result.evidence.cookieAudit).toMatchObject({
      initial: {
        complete: true,
        cookieCount: 2,
        matchedCookieCount: 0,
        cookies: [
          { name: "session_marker", domain: ".sample.example.net", ruleIds: [] },
          { name: "consent_state", domain: ".sample.example.net", ruleIds: [] },
        ],
      },
      catalog: [],
    });
  });

  it("publishes browser counts and separates blocked tracking attempts from received responses", () => {
    const blocked = {
      phaseAtStart: "before_choice" as const, responsePhase: null, responseAtMs: null, phaseAtCompletion: null,
      startedAtMs: 10, completedAtMs: null, url: "https://region1.google-analytics.com/g/collect",
      hostname: "region1.google-analytics.com", method: "POST", resourceType: "fetch", responseStatus: null,
      blockedByAudit: true, failed: true, sentCookieNames: [], receivedCookieNames: [],
    };
    const initial = flow({
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: {
          capturedAtMs: 20,
          cookies: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: true,
        },
        networkRequests: [blocked],
      },
    });
    const check = (controlId: string) => ({
      controlId, status: "pass" as const, required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/", method: "GET", summary: "", limitation: "", evidence: {},
    });
    const result = mergePrivacyBrowserChecks(
      [check("DS-PRIV-05"), check("DS-PRIV-06")],
      observation({ hostname: "talentoypersonas.com", initial }),
    );
    expect(result[0]).toMatchObject({
      status: "fail",
      evidence: { browserCookieCount: 1, browserCatalogMatchCount: 1, browserObservationComplete: true },
    });
    expect(result[1]).toMatchObject({
      status: "fail",
      evidence: {
        browserKnownTrackingRequestCount: 1,
        browserBlockedTrackingRequestCount: 1,
        browserTrackingResponseCount: 0,
      },
      limitation: expect.stringContaining("no prueban que se transmitieran"),
    });
  });

  it("keeps a complete cookie inventory evaluable when storage inspection is incomplete", () => {
    const initial = flow({
      status: "unknown",
      storageReadComplete: false,
      phaseEvidence: {
        ...flow().phaseEvidence,
        beforeChoice: {
          capturedAtMs: 20,
          cookies: [{ name: "_ga", domain: ".talentoypersonas.com", secure: true, httpOnly: false }],
          storageKeys: [],
          cookieReadComplete: true,
          storageReadComplete: false,
        },
        networkRequests: [{
          phaseAtStart: "before_choice", responsePhase: null, responseAtMs: null, phaseAtCompletion: null,
          startedAtMs: 10, completedAtMs: null, url: "https://region1.google-analytics.com/g/collect",
          hostname: "region1.google-analytics.com", method: "POST", resourceType: "fetch", responseStatus: null,
          blockedByAudit: true, failed: true, sentCookieNames: [], receivedCookieNames: [],
        }],
      },
    });
    const checks = mergePrivacyBrowserChecks([
      { controlId: "DS-PRIV-05", status: "unknown", required: true, severity: "medium", observedAt: new Date(), targetPath: "/", method: "GET", summary: "", limitation: "", evidence: {} },
      { controlId: "DS-PRIV-06", status: "unknown", required: true, severity: "medium", observedAt: new Date(), targetPath: "/", method: "GET", summary: "", limitation: "", evidence: {} },
    ], observation({ hostname: "talentoypersonas.com", initial }));

    expect(checks[0]).toMatchObject({ status: "fail", evidence: { browserObservationComplete: true, browserCookieCount: 1 } });
    expect(checks[1]).toMatchObject({ status: "fail", evidence: { browserObservationComplete: true } });
  });

  it("adds complete browser performance metrics to a provisional unknown DS-QUAL-02", () => {
    const performance = {
      profiles: [
        { profile: "mobile", status: "complete", fcpMs: 800, speedIndexMs: 1_000, lcpMs: 1_200, cls: 0.04, tbtMs: 45, ttfbMs: 100, transferBytes: 12_000, score: 94 },
        { profile: "desktop", status: "complete", fcpMs: 400, speedIndexMs: null, lcpMs: 700, cls: 0.01, tbtMs: 20, ttfbMs: 50, transferBytes: 8_000, score: 100 },
      ],
    } as const;
    const result = mergePrivacyBrowserChecks([{
      controlId: "DS-QUAL-02", status: "unknown", required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/careers?source=lab", method: "GET", summary: "", limitation: "",
      evidence: { inspected: true, responseTimeMs: 700, responseBytes: 45_000 },
    }], observation({ performance }));

    expect(result[0]).toMatchObject({
      status: "pass",
      evidence: {
        mobileFcpMs: 800,
        mobileSpeedIndexMs: 1_000,
        mobileScoreModelVersion: "lighthouse-13.6.0",
        mobileLcpMs: 1_200,
        mobileClsMilli: 40,
        mobileTbtMs: 45,
        mobileTtfbMs: 100,
        mobileTransferBytes: 12_000,
        mobileScore: 94,
        desktopFcpMs: 400,
        desktopLcpMs: 700,
        desktopScore: 100,
      },
    });
  });

  it("keeps complete browser performance usable when the independent HTTP probe exceeds its size limit", () => {
    const performance = {
      profiles: [
        { profile: "mobile", status: "complete", fcpMs: 800, speedIndexMs: 1_000, lcpMs: 1_200, cls: 0.04, tbtMs: 45, ttfbMs: 100, transferBytes: 12_000, score: 94 },
        { profile: "desktop", status: "complete", fcpMs: 400, speedIndexMs: null, lcpMs: 700, cls: 0.01, tbtMs: 20, ttfbMs: 50, transferBytes: 8_000, score: 100 },
      ],
    } as const;
    const result = mergePrivacyBrowserChecks([{
      controlId: "DS-QUAL-02", status: "unknown", required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/careers?source=lab", method: "GET", summary: "", limitation: "",
      evidence: { inspected: false, probeErrorCode: "response_size_limit_exceeded" },
    }], observation({ performance }));

    expect(result[0]).toMatchObject({
      status: "pass",
      summary: "Perfiles de móvil y escritorio medidos; la respuesta HTTP inicial no pudo medirse (response_size_limit_exceeded).",
      evidence: {
        inspected: false,
        probeErrorCode: "response_size_limit_exceeded",
        mobileScore: 94,
        desktopScore: 100,
      },
    });
  });

  it("keeps DS-QUAL-02 unknown for incomplete profiles and fails a slow observed response", () => {
    const performance = {
      profiles: [
        { profile: "mobile", status: "complete", fcpMs: 800, speedIndexMs: 1_000, lcpMs: 1_200, cls: 0.04, tbtMs: 45, ttfbMs: 100, transferBytes: 12_000, score: 94 },
        { profile: "desktop", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null, tbtMs: null, ttfbMs: null, transferBytes: null, score: null, diagnostic: { code: "required_measurement_missing", missingMetrics: ["fcpMs", "lcpMs"] } },
      ],
    } as const;
    const result = mergePrivacyBrowserChecks([{
      controlId: "DS-QUAL-02", status: "pass", required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/careers?source=lab", method: "GET", summary: "", limitation: "",
      evidence: { inspected: true, responseTimeMs: 700, responseBytes: 45_000 },
    }], observation({ performance }));

    expect(result[0]).toMatchObject({
      status: "unknown",
      evidence: {
        mobileFcpMs: 800,
        mobileSpeedIndexMs: 1_000,
        mobileScoreModelVersion: "lighthouse-13.6.0",
        mobileLcpMs: 1_200,
        mobileClsMilli: 40,
        mobileTbtMs: 45,
        mobileTtfbMs: 100,
        mobileTransferBytes: 12_000,
        mobileScore: 94,
        desktopDiagnosticCode: "required_measurement_missing",
        desktopMissingMetricsMask: 5,
      },
    });
    expect(result[0]?.evidence).not.toHaveProperty("desktopScore");

    const slow = mergePrivacyBrowserChecks([{
      controlId: "DS-QUAL-02", status: "unknown", required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/careers?source=lab", method: "GET", summary: "", limitation: "",
      evidence: { inspected: true, responseTimeMs: 2_501, responseBytes: 45_000 },
    }], observation({ performance: {
      profiles: [
        { profile: "mobile", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null, tbtMs: null, ttfbMs: null, transferBytes: null, score: null },
        { profile: "desktop", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null, tbtMs: null, ttfbMs: null, transferBytes: null, score: null },
      ],
    } }));
    expect(slow[0]).toMatchObject({ status: "fail", evidence: { responseTimeMs: 2_501 } });
  });

  it("retains measured metrics from an incomplete mobile profile alongside complete desktop metrics", () => {
    const result = mergePrivacyBrowserChecks([{
      controlId: "DS-QUAL-02", status: "unknown", required: true, severity: "medium", observedAt: new Date(),
      targetPath: "/careers?source=lab", method: "GET", summary: "", limitation: "",
      evidence: { inspected: true, responseTimeMs: 700, responseBytes: 45_000 },
    }], observation({ performance: {
      profiles: [
        {
          profile: "mobile", status: "unknown", fcpMs: 900, speedIndexMs: 1_100, lcpMs: null,
          cls: 0.03, tbtMs: 70, ttfbMs: 150, transferBytes: 14_000, score: null,
          diagnostic: { code: "required_measurement_missing", missingMetrics: ["lcpMs", "score"] },
        },
        {
          profile: "desktop", status: "complete", fcpMs: 450, speedIndexMs: null, lcpMs: 800,
          cls: 0.01, tbtMs: 25, ttfbMs: 80, transferBytes: 10_000, score: 99,
        },
      ],
    } }));

    expect(result[0]).toMatchObject({
      status: "unknown",
      evidence: {
        mobileFcpMs: 900,
        mobileSpeedIndexMs: 1_100,
        mobileClsMilli: 30,
        mobileTbtMs: 70,
        mobileTtfbMs: 150,
        mobileTransferBytes: 14_000,
        mobileDiagnosticCode: "required_measurement_missing",
        mobileMissingMetricsMask: 132,
        desktopFcpMs: 450,
        desktopLcpMs: 800,
        desktopScore: 99,
      },
    });
    expect(result[0]?.evidence).not.toHaveProperty("mobileLcpMs");
    expect(result[0]?.evidence).not.toHaveProperty("mobileScore");
  });

  it("retains confirmed services and completed third-party destinations without assigning unknown companies", () => {
    const result = getObservedPublicServices(observation({
      initial: flow({
        completedHostsAfterChoice: ["www.google-analytics.com", "grumphya.com", "unknown-destination.net"],
        cookiesAfterChoice: [{ name: "_ga", domain: ".grumphya.com", secure: true, httpOnly: false }],
      }),
    }));
    expect(result).toEqual([
      { providerId: "google-analytics", domain: "www.google-analytics.com" },
      { providerId: identifyUnattributedProviderDestination("unknown-destination.net").providerId, domain: "unknown-destination.net" },
    ]);
  });

  it("gives a full score when the homepage has no consent prompt or observed tracking", () => {
    const result = assessPrivacyObservation(observation());
    expect(result.score).toBe(100);
    expect(result.assessedCriteria).toBe(1);
    expect(result.notApplicableCriteria).toBe(4);
    expect(result.criteria[0]?.status).toBe("evaluated");
  });

  it("penalizes confirmed analytics before consent while retaining unknown observations", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ consentPromptDetected: true, signalHostsAfterChoice: ["www.google-analytics.com"],
        completedHostsAfterChoice: ["www.google-analytics.com"],
        cookiesAfterChoice: [{ name: "_ga", domain: ".grumphya.com", secure: true, httpOnly: false }], }),
      accept: flow({ consentPromptDetected: true }),
      reject: flow({ consentPromptDetected: true, rejectionPersistedAfterReload: true }),
    }));
    expect(result.criteria[0]?.status).toBe("evaluated");
    expect(result.criteria[0]?.confirmedFindings).toBe(1);
    expect(result.criteria[0]?.awarded).toBe(29.5);
  });

  it("keeps request-only activity outside the cookie-first criterion", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ signalHostsAfterChoice: ["www.google-analytics.com"] }),
    }));
    expect(result.criteria[0]?.status).toBe("evaluated");
    expect(result.criteria[0]?.confirmedFindings).toBe(0);
    expect(result.criteria[0]?.unknownFindings).toBe(0);
    expect(result.criteria[0]?.awarded).toBe(30);
  });

  it("lists a confirmed CMP and its preference cookie without scoring it as tracking", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({
        signalHostsAfterChoice: ["consent.didomi.io"],
        completedHostsAfterChoice: ["consent.didomi.io"],
        cookiesAfterChoice: [{ name: "didomi_token", domain: ".grumphya.com", secure: true, httpOnly: false }],
      }),
    }));

    expect(result.score).toBe(100);
    expect(result.criteria[0]?.confirmedFindings).toBe(0);
    expect(result.criteria[0]?.unknownFindings).toBe(0);
    expect(result.evidence.providers).toContain("Didomi");
    expect(result.evidence.cookieNames).toContain("didomi_token");
  });

  it("keeps incomplete capture unknown without erasing confirmed evidence", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ status: "unknown", cookieReadComplete: false,
        signalHostsAfterChoice: ["www.google-analytics.com"], completedHostsAfterChoice: ["www.google-analytics.com"] }),
    }));
    expect(result.criteria[0]?.status).toBe("unknown");
  });

  it("publishes bounded cookie, provider and third-party domain names without cookie values", () => {
    const cookiesAfterChoice = Array.from({ length: 6 }, (_, index) => ({
      name: `_ga_session_${index}`, domain: ".grumphya.com", secure: true, httpOnly: false,
    }));
    const result = assessPrivacyObservation(observation({
      initial: flow({ consentPromptDetected: true }),
      accept: flow({ consentPromptDetected: true, completedHostsAfterChoice: ["www.google-analytics.com"], cookiesAfterChoice }),
      reject: flow({ consentPromptDetected: true, rejectionPersistedAfterReload: true }),
    }));
    expect(result.evidence).toMatchObject({
      cookieNames: cookiesAfterChoice.map(({ name }) => name),
      providers: ["Google Analytics"],
      domains: ["www.google-analytics.com"],
      cookieAudit: { initial: { complete: true, cookieCount: 0 }, accept: { status: "evaluated" }, reject: { status: "evaluated" } },
    });
    expect(result.criteria[1]?.status).toBe("evaluated");
    expect(result.criteria[1]?.confirmedFindings).toBe(1);
  });

  it("evaluates a persisted provider disable and penalizes confirmed activity that continues", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ consentPromptDetected: true }),
      accept: flow({ consentPromptDetected: true, completedHostsAfterChoice: ["www.google-analytics.com"] }),
      reject: flow({ consentPromptDetected: true, rejectionPersistedAfterReload: true }),
      vendorControlCoverage: "complete",
      vendorControls: [{
        provider: "Google Analytics", status: "evaluated", declaredLegitimateInterest: true, toggleCount: 2,
        actionsToDisable: 3, disabled: true, persistedDisabled: true,
        signalHostsAfterDisable: ["google-analytics.com"],
        completedHostsAfterDisable: ["google-analytics.com"],
        cookiesAfterDisable: [{ name: "_ga", domain: "grumphya.com" }],
      }],
    }));
    expect(result.criteria[4]?.status).toBe("evaluated");
    expect(result.criteria[4]?.confirmedFindings).toBe(4);
    expect(result.criteria[4]?.deduction).toBe(1.75);
    expect(result.evidence.providers).toContain("Google Analytics");
  });

  it("keeps provider effect unknown when the accepted baseline never activated it", () => {
    const result = assessPrivacyObservation(observation({
      initial: flow({ consentPromptDetected: true }),
      accept: flow({ consentPromptDetected: true }),
      reject: flow({ consentPromptDetected: true, rejectionPersistedAfterReload: true }),
      vendorControlCoverage: "complete",
      vendorControls: [{
        provider: "Google Analytics", status: "evaluated", declaredLegitimateInterest: false, toggleCount: 1,
        actionsToDisable: 1, disabled: true, persistedDisabled: true,
        signalHostsAfterDisable: [], completedHostsAfterDisable: [], cookiesAfterDisable: [],
      }],
    }));
    expect(result.criteria[4]?.status).toBe("unknown");
    expect(result.criteria[4]?.unknownFindings).toBe(1);
  });
});
