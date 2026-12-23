import { describe, expect, it } from "vitest";
import { parsePrivacyBrowserObservation, PRIVACY_BROWSER_MAX_RESPONSE_BYTES } from "./privacy-browser-contract.js";

const EXPECTED = { requestId: "123e4567-e89b-42d3-a456-426614174000", hostname: "talentoypersonas.com" };

describe("privacy browser response contract", () => {
  it("allows the full evidence payload produced by a high-request site", () => {
    expect(PRIVACY_BROWSER_MAX_RESPONSE_BYTES).toBeGreaterThan(260_819);
    expect(parsePrivacyBrowserObservation(makeObservation(), EXPECTED).status).toBe("partial");
  });

  it("reports the dedicated size error instead of treating its envelope as an observation", () => {
    expect(() => parsePrivacyBrowserObservation({
      protocolVersion: 1,
      requestId: EXPECTED.requestId,
      hostname: EXPECTED.hostname,
      status: "unknown",
      code: "privacy_browser_output_too_large",
    }, EXPECTED)).toThrow("executor_response_too_large");
  });

  it("rejects an incomplete observation before assessor code can throw", () => {
    expect(() => parsePrivacyBrowserObservation({ ...makeObservation(), reject: {} }, EXPECTED))
      .toThrow("executor_response_invalid");
  });

  it("accepts only allowlisted internal Lighthouse failure metadata", () => {
    const profile = {
      profile: "mobile", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null,
      tbtMs: null, ttfbMs: null, transferBytes: null, score: null,
      diagnostic: { code: "browser_observation_error", runtimeFailure: { stage: "run_lighthouse", errorClass: "target_closed" } },
    };
    const observation = { ...makeObservation(), performance: { profiles: [profile, { ...profile, profile: "desktop" }] } };
    expect(parsePrivacyBrowserObservation(observation, EXPECTED).performance).toEqual(observation.performance);
    expect(() => parsePrivacyBrowserObservation({
      ...makeObservation(),
      performance: { profiles: [{ ...profile, diagnostic: { ...profile.diagnostic, message: "private page data" } }, { ...profile, profile: "desktop" }] },
    }, EXPECTED)).toThrow("executor_response_invalid");
  });

  it("validates an optional informational acknowledgement flow without changing the existing flows", () => {
    const flow = {
      phaseEvidence: { beforeChoice: null, afterChoice: null, afterReload: null, networkRequests: [] },
      cookiesAfterChoice: [], storageKeysAfterChoice: [], signalHostsAfterChoice: [], completedHostsAfterChoice: [],
    };
    const observation = { ...makeObservation(), informationNoticeAcknowledgement: flow };
    expect(parsePrivacyBrowserObservation(observation, EXPECTED).informationNoticeAcknowledgement).toEqual(flow);
    expect(() => parsePrivacyBrowserObservation({ ...makeObservation(), informationNoticeAcknowledgement: {} }, EXPECTED))
      .toThrow("executor_response_invalid");
  });

  it("accepts legacy request events and validates sanitized response metadata when present", () => {
    const observation = makeObservation();
    (observation.initial.phaseEvidence.networkRequests as unknown[]).push({
      requestContentType: "application/json",
      requestDeclaredContentLength: 128,
      responseContentType: "application/json",
      responseContentLength: 1024,
      redirectedFromHostname: "example.com",
      redirectToHostname: "collector.example.net",
    });
    expect(parsePrivacyBrowserObservation(observation, EXPECTED).status).toBe("partial");

    const invalidObservation = makeObservation();
    (invalidObservation.initial.phaseEvidence.networkRequests as unknown[]).push({
      requestContentType: "application/json\nset-cookie: secret",
      requestDeclaredContentLength: Number.MAX_SAFE_INTEGER + 1,
      responseContentType: "application/json\nset-cookie: secret",
      responseContentLength: 1024,
      redirectedFromHostname: "collector.example.net/path?token=secret",
      redirectToHostname: "collector.example.net/path?token=secret",
    });
    expect(() => parsePrivacyBrowserObservation(invalidObservation, EXPECTED)).toThrow("executor_response_invalid");
  });

  it("accepts optional consent withdrawal evidence and rejects unbounded or raw evidence", () => {
    const withdrawal = {
      status: "evaluated", reasonCode: "withdrawal_persisted", actionsToWithdraw: 3,
      withdrawalPersistedAfterReload: true,
      phaseEvidence: { beforeWithdrawal: null, choiceActionAtMs: 1200, afterWithdrawal: null,
        reloadStartedAtMs: 2400, afterReload: null },
    };
    const observation = { ...makeObservation(), accept: { ...makeObservation().accept, withdrawal } };
    expect(parsePrivacyBrowserObservation(observation, EXPECTED).accept.withdrawal).toEqual(withdrawal);
    expect(() => parsePrivacyBrowserObservation({ ...observation, accept: { ...observation.accept,
      withdrawal: { ...withdrawal, rawPayload: "secret" } } }, EXPECTED)).toThrow("executor_response_invalid");
    expect(() => parsePrivacyBrowserObservation({ ...observation, accept: { ...observation.accept,
      withdrawal: { ...withdrawal, reasonCode: "success" } } }, EXPECTED)).toThrow("executor_response_invalid");
  });

  it("accepts tracker parameter names from the allowlist only and never values", () => {
    const withParams = (trackerQueryParams: unknown) => {
      const observation = makeObservation();
      (observation.initial.phaseEvidence.networkRequests as unknown[]).push({ trackerQueryParams });
      return observation;
    };
    expect(parsePrivacyBrowserObservation(withParams([]), EXPECTED).status).toBe("partial");
    expect(parsePrivacyBrowserObservation(withParams(["mid", "Red3"]), EXPECTED).status).toBe("partial");
    expect(() => parsePrivacyBrowserObservation(withParams(["email"]), EXPECTED)).toThrow("executor_response_invalid");
    expect(() => parsePrivacyBrowserObservation(withParams(["mid", "mid"]), EXPECTED)).toThrow("executor_response_invalid");
    expect(() => parsePrivacyBrowserObservation(withParams("mid=abc"), EXPECTED)).toThrow("executor_response_invalid");
    expect(() => parsePrivacyBrowserObservation(withParams(["MID"]), EXPECTED)).toThrow("executor_response_invalid");
    expect(() => parsePrivacyBrowserObservation(withParams([{ name: "mid", value: "abc" }]), EXPECTED))
      .toThrow("executor_response_invalid");
  });
});

function makeObservation() {
  const flow = {
    phaseEvidence: { beforeChoice: null, afterChoice: null, afterReload: null, networkRequests: [] },
    cookiesAfterChoice: [],
    storageKeysAfterChoice: [],
    signalHostsAfterChoice: [],
    completedHostsAfterChoice: [],
  };
  return {
    protocolVersion: 1,
    ...EXPECTED,
    status: "partial",
    initial: flow,
    accept: flow,
    reject: flow,
    vendorControls: [],
    thirdPartyRequestHosts: [],
  };
}
