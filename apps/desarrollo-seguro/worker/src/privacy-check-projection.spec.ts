import { describe, expect, it } from "vitest";
import { projectPrivacyBrowserCheck } from "./privacy-check-projection.js";
import { projectionCheck, projectionFlow, projectionObservation } from "./privacy-browser-projection-fixtures.js";

const trackingRequest = {
  phaseAtStart: "before_choice" as const,
  responsePhase: "before_choice" as const,
  responseAtMs: 20,
  phaseAtCompletion: "before_choice" as const,
  startedAtMs: 10,
  completedAtMs: 21,
  url: "https://region1.google-analytics.com/g/collect",
  hostname: "region1.google-analytics.com",
  method: "POST",
  resourceType: "fetch",
  responseStatus: 204,
  blockedByAudit: false,
  failed: false,
  sentCookieNames: [],
  receivedCookieNames: [],
};

const beforeChoiceSnapshot = {
  capturedAtMs: 20,
  cookies: [{ name: "_ga", domain: "talentoypersonas.com", secure: true, httpOnly: false }],
  storageKeys: [],
  cookieReadComplete: true,
  storageReadComplete: true,
};

describe("projectPrivacyBrowserCheck", () => {
  it("preserves full DS-PRIV-05/06 checks and separates blocked requests from received responses", () => {
    const cookieCheck = projectionCheck("DS-PRIV-05");
    const trackerCheck = projectionCheck("DS-PRIV-06");
    const observation = projectionObservation({
      initial: projectionFlow({
        phaseEvidence: {
          ...projectionFlow().phaseEvidence,
          beforeChoice: beforeChoiceSnapshot,
          networkRequests: [
            { ...trackingRequest, blockedByAudit: true, responseAtMs: null, responsePhase: null, phaseAtCompletion: null, responseStatus: null, completedAtMs: null, failed: true },
            trackingRequest,
          ],
        },
      }),
    });

    expect(projectPrivacyBrowserCheck(cookieCheck, observation)).toEqual({
      ...cookieCheck,
      status: "fail",
      summary: "",
      limitation: "Cookies observadas en Chromium antes de elegir; la relación con un servicio requiere coincidencia con el catálogo local y una solicitud del mismo flujo.",
      evidence: {
        ...cookieCheck.evidence,
        browserObservationComplete: true,
        browserCookieCount: 1,
        browserInsecureCookieCount: 0,
        browserCatalogMatchCount: 1,
        inspected: true,
      },
    });
    expect(projectPrivacyBrowserCheck(trackerCheck, observation)).toEqual({
      ...trackerCheck,
      status: "fail",
      summary: "",
      limitation: "Una solicitud iniciada demuestra un intento. Las bloqueadas por el auditor no prueban que se transmitieran datos; el detalle separa intentos bloqueados y respuestas recibidas.",
      evidence: {
        ...trackerCheck.evidence,
        browserObservationComplete: true,
        browserThirdPartyRequestCount: 2,
        browserKnownTrackingRequestCount: 2,
        browserBlockedTrackingRequestCount: 1,
        browserTrackingResponseCount: 1,
        inspected: true,
      },
    });
  });

  it("keeps cookie coverage independent from storage and fails a known tracker in an incomplete network snapshot", () => {
    const observation = projectionObservation({
      initial: projectionFlow({
        status: "unknown",
        storageReadComplete: false,
        phaseEvidence: {
          ...projectionFlow().phaseEvidence,
          beforeChoice: { ...beforeChoiceSnapshot, storageReadComplete: false },
          networkRequests: [{ ...trackingRequest, blockedByAudit: true, responseAtMs: null, responsePhase: null, phaseAtCompletion: null, responseStatus: null, completedAtMs: null, failed: true }],
          networkRequestsComplete: false,
        },
      }),
    });
    const cookieCheck = projectionCheck("DS-PRIV-05");
    const trackerCheck = projectionCheck("DS-PRIV-06");

    expect(projectPrivacyBrowserCheck(cookieCheck, observation)).toMatchObject({
      status: "fail",
      evidence: { inspected: true, browserObservationComplete: true, browserCookieCount: 1, browserCatalogMatchCount: 1 },
    });
    expect(projectPrivacyBrowserCheck(trackerCheck, observation)).toMatchObject({
      status: "fail",
      evidence: { inspected: false, browserObservationComplete: false, browserKnownTrackingRequestCount: 1, browserBlockedTrackingRequestCount: 1, browserTrackingResponseCount: 0 },
    });
  });

  it("does not attach an initial HTTP probe error to conclusive Chromium privacy results", () => {
    const cookieCheck = {
      ...projectionCheck("DS-PRIV-05"),
      evidence: { ...projectionCheck("DS-PRIV-05").evidence, probeErrorCode: "request_timeout" },
    };
    const trackerCheck = {
      ...projectionCheck("DS-PRIV-06"),
      evidence: { ...projectionCheck("DS-PRIV-06").evidence, probeErrorCode: "request_timeout" },
    };
    const observation = projectionObservation({
      initial: projectionFlow({
        phaseEvidence: {
          ...projectionFlow().phaseEvidence,
          beforeChoice: beforeChoiceSnapshot,
          networkRequests: [trackingRequest],
        },
      }),
    });

    expect(projectPrivacyBrowserCheck(cookieCheck, observation)?.evidence).not.toHaveProperty("probeErrorCode");
    expect(projectPrivacyBrowserCheck(trackerCheck, observation)?.evidence).not.toHaveProperty("probeErrorCode");

    const incompleteObservation = projectionObservation({
      initial: projectionFlow({
        pageLoaded: false,
        phaseEvidence: { ...projectionFlow().phaseEvidence, beforeChoice: null },
      }),
    });
    expect(projectPrivacyBrowserCheck(cookieCheck, incompleteObservation)?.evidence.probeErrorCode).toBe("request_timeout");
    expect(projectPrivacyBrowserCheck(trackerCheck, incompleteObservation)?.evidence.probeErrorCode).toBe("request_timeout");
  });

  it("marks an unobserved cookie inventory and an incomplete unmatched network as unknown", () => {
    const observation = projectionObservation({
      initial: projectionFlow({
        pageLoaded: true,
        phaseEvidence: {
          ...projectionFlow().phaseEvidence,
          beforeChoice: { ...beforeChoiceSnapshot, cookies: [], cookieReadComplete: false },
          networkRequests: [],
          networkRequestsComplete: false,
        },
      }),
    });
    expect(projectPrivacyBrowserCheck(projectionCheck("DS-PRIV-05"), observation)).toMatchObject({
      status: "unknown", evidence: { inspected: false, browserCookieCount: 0, browserObservationComplete: false },
    });
    expect(projectPrivacyBrowserCheck(projectionCheck("DS-PRIV-06"), observation)).toMatchObject({
      status: "unknown", evidence: { inspected: false, browserKnownTrackingRequestCount: 0, browserTrackingResponseCount: 0 },
    });
  });

  it("does not alter controls outside the two privacy projections", () => {
    expect(projectPrivacyBrowserCheck(projectionCheck("DS-QUAL-02"), projectionObservation())).toBeNull();
  });
});
