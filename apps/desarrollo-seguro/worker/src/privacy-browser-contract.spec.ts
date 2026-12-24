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
      consentPromptDetected: null, rejectCandidatesEvaluated: null,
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

  it("accepts the control counters when they agree with the initial load", () => {
    const withBanner = withControlCounters(true, 2);
    expect(parsePrivacyBrowserObservation(withBanner, EXPECTED)).toMatchObject({ bannerDetected: true, candidatesEvaluated: 2 });
    expect(parsePrivacyBrowserObservation(withControlCounters(false, 0), EXPECTED))
      .toMatchObject({ bannerDetected: false, candidatesEvaluated: 0 });
    expect(parsePrivacyBrowserObservation(withControlCounters(null, null), EXPECTED))
      .toMatchObject({ bannerDetected: null, candidatesEvaluated: null });
  });

  it("rejects missing, mistyped, negative or non-integer control counters", () => {
    const invalid = [
      { ...makeObservation(), bannerDetected: undefined },
      { ...makeObservation(), candidatesEvaluated: undefined },
      { ...makeObservation(), bannerDetected: "true" },
      { ...withControlCounters(true, 1), candidatesEvaluated: -1 },
      { ...withControlCounters(true, 1), candidatesEvaluated: 1.5 },
      { ...withControlCounters(true, 1), candidatesEvaluated: "1" },
      { ...withControlCounters(true, 1), initial: { ...withControlCounters(true, 1).initial, rejectCandidatesEvaluated: undefined } },
    ];
    for (const observation of invalid) {
      expect(() => parsePrivacyBrowserObservation(observation, EXPECTED)).toThrow("executor_response_invalid");
    }
  });

  it("rejects counters that disagree with the initial load or with each other", () => {
    const invalid = [
      { ...withControlCounters(true, 1), candidatesEvaluated: 2 },
      { ...withControlCounters(true, 1), bannerDetected: false },
      { ...withControlCounters(true, 1), bannerDetected: null },
      { ...withControlCounters(false, 0), candidatesEvaluated: null },
      { ...withControlCounters(false, 1), candidatesEvaluated: 1 },
    ];
    for (const observation of invalid) {
      expect(() => parsePrivacyBrowserObservation(observation, EXPECTED)).toThrow("executor_response_invalid");
    }
  });

  it("validates the exact initial.didomi shape and rejects values outside the specification", () => {
    const didomi = {
      captureStatus: "complete",
      detection: { status: "indeterminate", distinctSignalKinds: ["sdk_global"] },
      sdkOrigin: "first_party_custom_domain",
      sdkRequests: [
        { ok: true, record: { url: "https://www.ejemplo.es/didomi/loader.js", initiator: "https://www.ejemplo.es/",
          responseStatus: 200, configPresent: true, capturedAt: "2026-12-23T22:15:00.000Z" } },
        { ok: false, code: "missing_field:initiator" },
      ],
      cookiesCreatedAfterInit: ["didomi_dcs"],
      didomiDcs: "undetermined",
    };
    const withDidomi = (value: unknown) => ({ ...makeObservation(), initial: { ...makeObservation().initial, didomi: value } });
    expect(parsePrivacyBrowserObservation(withDidomi(didomi), EXPECTED).initial.didomi).toEqual(didomi);
    expect(parsePrivacyBrowserObservation(withDidomi({ ...didomi, detection: null, sdkOrigin: null, didomiDcs: null,
      cookiesCreatedAfterInit: [], sdkRequests: [], captureStatus: "failed" }), EXPECTED).initial.didomi).toBeDefined();

    const invalid: unknown[] = [
      {},
      { ...didomi, captureStatus: "ok" },
      { ...didomi, rawBody: "secret" },
      { ...didomi, detection: { status: "detected", distinctSignalKinds: ["cookie_value"] } },
      { ...didomi, sdkOrigin: "tercero" },
      { ...didomi, didomiDcs: "exempt" },
      { ...didomi, cookiesCreatedAfterInit: ["_ga"] },
      { ...didomi, sdkRequests: [{ ok: true, record: { ...didomi.sdkRequests[0]!.record, url: "https://www.ejemplo.es/didomi/loader.js?uid=1" } }] },
      { ...didomi, sdkRequests: [{ ok: true, record: { ...didomi.sdkRequests[0]!.record, initiator: "https://www.ejemplo.es/?a=1#b" } }] },
      { ...didomi, sdkRequests: [{ ok: true, record: { ...didomi.sdkRequests[0]!.record, url: "https://user:pw@www.ejemplo.es/x.js" } }] },
      { ...didomi, sdkRequests: [{ ok: true, record: { ...didomi.sdkRequests[0]!.record, responseStatus: 700 } }] },
      { ...didomi, sdkRequests: [{ ok: true, record: { ...didomi.sdkRequests[0]!.record, extra: 1 } }] },
    ];
    for (const value of invalid) {
      expect(() => parsePrivacyBrowserObservation(withDidomi(value), EXPECTED)).toThrow("executor_response_invalid");
    }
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

  it("rejects redirect hostnames with malformed DNS labels", () => {
    for (const hostname of ["a..b.example.com", "-a.example.com", "a-.example.com", `${"a".repeat(64)}.example.com`]) {
      const observation = makeObservation();
      (observation.initial.phaseEvidence.networkRequests as unknown[]).push({ redirectToHostname: hostname });
      expect(() => parsePrivacyBrowserObservation(observation, EXPECTED), hostname).toThrow("executor_response_invalid");
    }
  });

  it("keeps accepting redirect hostnames that the browser reports as valid", () => {
    for (const hostname of ["EXAMPLE.com", "example.com.", "a_b.example.com", "192.0.2.1", "[2001:db8::1]",
      `${"a".repeat(63)}.example.com`, "xn--espaa-rta.example"]) {
      const observation = makeObservation();
      (observation.initial.phaseEvidence.networkRequests as unknown[]).push({ redirectToHostname: hostname });
      expect(parsePrivacyBrowserObservation(observation, EXPECTED).status, hostname).toBe("partial");
    }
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
    consentPromptDetected: null,
    rejectCandidatesEvaluated: null,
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
    bannerDetected: null,
    candidatesEvaluated: null,
  };
}

/** Observación con controles localizados en la carga inicial: banner presente y `n` candidatos de rechazo. */
function withControlCounters(bannerDetected: boolean | null, candidatesEvaluated: number | null) {
  const observation = makeObservation();
  const initial = { ...observation.initial, consentPromptDetected: bannerDetected, rejectCandidatesEvaluated: candidatesEvaluated };
  return { ...observation, initial, bannerDetected, candidatesEvaluated };
}
