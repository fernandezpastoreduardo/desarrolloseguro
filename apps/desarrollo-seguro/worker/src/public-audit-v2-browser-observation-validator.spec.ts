import { describe, expect, it } from "vitest";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import {
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  MAX_THIRD_PARTY_REQUESTS,
  PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES,
} from "./public-audit-v2-browser-observation-types.js";

const REQUESTED = { afterRejectRequested: true } as const;
const NOT_REQUESTED = { afterRejectRequested: false } as const;

const COOKIE = { name: "session", domain: "example.es", secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" };
const STORAGE = { storageKind: "local_storage", keyName: "theme", hostname: "example.es" };
const THIRD_PARTY = { hostname: "tracker.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: false };

function observed(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "observed",
    failureCode: null,
    requestedHostname: "example.es",
    observedAt: "2026-12-17T10:00:00.000Z",
    pageLoad: "complete",
    pendingRequestCount: 0,
    cookies: [COOKIE],
    webStorage: [STORAGE],
    thirdPartyRequests: [THIRD_PARTY],
    discardedEntries: 0, unreadEntries: 0,
    ...overrides,
  };
}

function applied(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: "applied",
    observedAt: "2026-12-17T10:00:00.000Z",
    cookies: [COOKIE],
    webStorage: [STORAGE],
    thirdPartyRequests: [THIRD_PARTY],
    pageLoad: "complete",
    pendingRequestCount: 0,
    ...overrides,
  };
}

function failed(): Record<string, unknown> {
  return {
    ...observed(),
    status: "failed",
    failureCode: "navigation_timeout",
    pageLoad: null,
    pendingRequestCount: null,
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
  };
}

describe("observation validator: afterReject presence and flag", () => {
  it("accepts an observation without afterReject when none was requested", () => {
    expect(observationIssues(observed(), NOT_REQUESTED)).toEqual([]);
    expect(observationIssues(observed())).toEqual([]);
  });

  it("accepts an applied afterReject on an observed result when requested", () => {
    expect(observationIssues(observed({ afterReject: applied() }), REQUESTED)).toEqual([]);
  });

  it("accepts every closed non-applied status when requested", () => {
    for (const status of PUBLIC_AUDIT_V2_AFTER_REJECT_NON_APPLIED_STATUSES) {
      expect(observationIssues(observed({ afterReject: { status } }), REQUESTED), status).toEqual([]);
    }
  });

  it("acepta el motivo cerrado del clic no aplicado o incierto y rechaza un motivo fuera de vocabulario (INCREJ)", () => {
    expect(observationIssues(observed({ afterReject: { status: "click_not_applied", causeCode: "consent_control_not_actionable" } }), REQUESTED))
      .toEqual([]);
    expect(observationIssues(observed({ afterReject: { status: "click_uncertain", causeCode: "consent_action_outcome_uncertain" } }), REQUESTED))
      .toEqual([]);
    expect(observationIssues(observed({ afterReject: { status: "click_not_applied", causeCode: "https://example.net/x" } }), REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
    expect(observationIssues(observed({ afterReject: { status: "control_not_found", causeCode: "consent_control_stale" } }), REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
  });

  it("accepts the closed ambiguity detail only with control_ambiguous, and rejects a malformed one (CUB2)", () => {
    const detail = {
      candidateCount: 2, mechanismCount: 2, perMechanismCounts: [1, 1], roleCounts: { button: 2, link: 0 },
      positions: ["bottom_right", "bottom_right"], hiddenCount: 0, tieReason: "multiple_mechanisms",
    };
    expect(observationIssues(observed({ afterReject: { status: "control_ambiguous", ambiguity: detail } }), REQUESTED)).toEqual([]);
    expect(observationIssues(observed({ afterReject: { status: "control_ambiguous", ambiguity: { ...detail, label: "Rechazar" } } }), REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
    expect(observationIssues(observed({ afterReject: { status: "click_uncertain", ambiguity: detail } }), REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects afterReject when it was not requested, even if well formed", () => {
    expect(observationIssues(observed({ afterReject: applied() }), NOT_REQUESTED)).toEqual(["observation_after_reject_unexpected"]);
    expect(observationIssues(observed({ afterReject: { status: "click_uncertain" } }))).toEqual(["observation_after_reject_unexpected"]);
  });

  it("rejects afterReject on a failed observation, which never reaches the step", () => {
    expect(observationIssues({ ...failed(), afterReject: { status: "reading_failed" } }, REQUESTED)).toEqual(["observation_after_reject_unexpected"]);
  });

  it("requires afterReject on an observed result when requested, and never fills it in", () => {
    expect(observationIssues(observed(), REQUESTED)).toEqual(["observation_after_reject_missing"]);
  });

  it("does not require afterReject on a failed observation even when requested", () => {
    expect(observationIssues(failed(), REQUESTED)).toEqual([]);
  });
});

describe("observation validator: afterReject strict shape", () => {
  it("rejects unknown status values without echoing them", () => {
    const issues = observationIssues(observed({ afterReject: { status: "https://leak.example.net/secret" } }), REQUESTED);
    expect(issues).toEqual(["after_reject_status_invalid"]);
  });

  it("rejects a non-object afterReject", () => {
    expect(observationIssues(observed({ afterReject: "applied" }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
    expect(observationIssues(observed({ afterReject: null }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects unknown fields on an applied result, including URLs and page text", () => {
    expect(observationIssues(observed({ afterReject: applied({ url: "https://example.es/" }) }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
    expect(observationIssues(observed({ afterReject: applied({ discardedEntries: 0 }) }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects an applied result without its reading fields instead of filling them", () => {
    const withoutPageLoad: Record<string, unknown> = { ...applied() };
    delete withoutPageLoad.pageLoad;
    expect(observationIssues(observed({ afterReject: withoutPageLoad }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects extra fields on non-applied results", () => {
    expect(observationIssues(observed({ afterReject: { status: "control_ambiguous", cookies: [] } }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects applied lists that are not arrays", () => {
    expect(observationIssues(observed({ afterReject: applied({ cookies: "none" }) }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects a complete page load with pending requests and an invalid page load value", () => {
    expect(observationIssues(observed({ afterReject: applied({ pendingRequestCount: 1 }) }), REQUESTED)).toEqual(["observation_page_load_inconsistent"]);
    expect(observationIssues(observed({ afterReject: applied({ pageLoad: "partial" }) }), REQUESTED)).toEqual(["observation_page_load_invalid"]);
  });
});

describe("observation validator: afterReject uses the same caps as before_consent", () => {
  it("accepts exactly the maxima and rejects one more entry in each list", () => {
    const cookies = Array.from({ length: MAX_COOKIES }, (_, index) => ({ ...COOKIE, name: `c${index}` }));
    const storage = Array.from({ length: MAX_STORAGE_KEYS }, (_, index) => ({ ...STORAGE, keyName: `k${index}` }));
    const third = Array.from({ length: MAX_THIRD_PARTY_REQUESTS }, (_, index) => ({ ...THIRD_PARTY, hostname: `t${index}.example.net` }));
    expect(observationIssues(observed({ afterReject: applied({ cookies, webStorage: storage, thirdPartyRequests: third }) }), REQUESTED)).toEqual([]);
    expect(observationIssues(observed({ afterReject: applied({ cookies: [...cookies, COOKIE] }) }), REQUESTED)).toEqual(["cookies_limit_exceeded"]);
    expect(observationIssues(observed({ afterReject: applied({ webStorage: [...storage, STORAGE] }) }), REQUESTED)).toEqual(["web_storage_limit_exceeded"]);
    expect(observationIssues(observed({ afterReject: applied({ thirdPartyRequests: [...third, THIRD_PARTY] }) }), REQUESTED)).toEqual(["third_party_requests_limit_exceeded"]);
  });

  it("rejects malformed entries inside the applied lists", () => {
    expect(observationIssues(observed({ afterReject: applied({ cookies: [{ ...COOKIE, value: "x" }] }) }), REQUESTED)).toEqual(["cookies_entry_invalid"]);
    expect(observationIssues(observed({ afterReject: applied({ thirdPartyRequests: [{ ...THIRD_PARTY, url: "https://x.example.net/" }] }) }), REQUESTED))
      .toEqual(["third_party_requests_entry_invalid"]);
  });
});

describe("observation validator: unknown top-level fields", () => {
  it("still rejects unknown top-level keys next to afterReject", () => {
    expect(observationIssues(observed({ afterReject: applied(), rawHtml: "<html>" }), REQUESTED)).toEqual(["observation_shape_invalid"]);
  });
});

describe("observation validator: afterReject observedAt", () => {
  it("requires observedAt in the applied block, in canonical ISO form", () => {
    expect(observationIssues(observed({ afterReject: applied({ observedAt: "not-a-date" }) }), REQUESTED))
      .toEqual(["after_reject_observed_at_invalid"]);
    const withoutObservedAt = applied();
    delete withoutObservedAt.observedAt;
    expect(observationIssues(observed({ afterReject: withoutObservedAt }), REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });
});

describe("observationIssues: medición sin cookies (C2a)", () => {
  const OBSERVED = {
    status: "observed", failureCode: null, requestedHostname: "example.org", observedAt: "2026-12-18T10:00:00.000Z",
    pageLoad: "complete", pendingRequestCount: 0, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
  };
  const COOKIELESS_REQUESTED = { afterRejectRequested: false, cookielessRequested: true } as const;
  const COOKIELESS_MEASURED = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "stored" }] } as const;

  it("accepts a measured result when it was requested, and the absence of the field when it was not", () => {
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: COOKIELESS_MEASURED }, COOKIELESS_REQUESTED)).toEqual([]);
    expect(observationIssues(OBSERVED, { afterRejectRequested: false })).toEqual([]);
  });

  it("accepts a both-proof measured result and keeps stored or repeated proofs on a non-measured status", () => {
    const both = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "hotjar", proof: "both" }] };
    const storedOnBudget = { status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "stored" }] };
    const repeatedOnFailed = { status: "not_measured_failed", completedProofs: ["repeated"], providers: [{ providerId: "hotjar", proof: "repeated" }] };
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: both }, COOKIELESS_REQUESTED)).toEqual([]);
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: storedOnBudget }, COOKIELESS_REQUESTED)).toEqual([]);
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: repeatedOnFailed }, COOKIELESS_REQUESTED)).toEqual([]);
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] } }, COOKIELESS_REQUESTED)).toEqual([]);
  });

  it("requires the field in an observed result when the measurement was requested", () => {
    expect(observationIssues(OBSERVED, COOKIELESS_REQUESTED)).toEqual(["observation_cookieless_missing"]);
  });

  it("rejects the field when it was not requested", () => {
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier: COOKIELESS_MEASURED }, { afterRejectRequested: false }))
      .toEqual(["observation_cookieless_unexpected"]);
  });

  it("does not require the field in a failed observation", () => {
    const failed = { ...OBSERVED, status: "failed", failureCode: "navigation_failed", pageLoad: null, pendingRequestCount: null };
    expect(observationIssues(failed, COOKIELESS_REQUESTED)).toEqual([]);
  });

  it.each([
    ["a status outside the closed set", { status: "measured_by_guess", completedProofs: [], providers: [] }, "cookieless_status_invalid"],
    ["extra keys", { status: "measured", completedProofs: ["stored", "repeated"], providers: [], values: [] }, "cookieless_shape_invalid"],
    ["a `both` proof on a failed measurement", { status: "not_measured_failed", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "both" }] }, "cookieless_providers_invalid"],
    ["providers on a disabled measurement", { status: "not_measured_disabled", completedProofs: [], providers: [{ providerId: "google-analytics", proof: "stored" }] }, "cookieless_providers_invalid"],
    ["an unsorted provider list", { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "meta-pixel", proof: "stored" }, { providerId: "google-analytics", proof: "stored" }] }, "cookieless_providers_invalid"],
    ["a duplicated provider", { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "stored" }, { providerId: "google-analytics", proof: "stored" }] }, "cookieless_providers_invalid"],
    ["a proof other than stored, repeated or both", { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "value" }] }, "cookieless_providers_invalid"],
    ["a providerId with uppercase or spaces", { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "Google Analytics", proof: "stored" }] }, "cookieless_providers_invalid"],
  ])("rejects %s", (_label, cookielessIdentifier, issue) => {
    expect(observationIssues({ ...OBSERVED, cookielessIdentifier }, COOKIELESS_REQUESTED)).toEqual([issue]);
  });
});

describe("observationIssues: medición sin cookies tras rechazar", () => {
  const BOTH_REQUESTED = { afterRejectRequested: true, cookielessRequested: true } as const;
  const STORED = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "stored" }] } as const;
  /** Tras rechazar solo hay «almacenado»: nunca «repetido» completada. */
  const AFTER_STORED = { status: "measured", completedProofs: ["stored"], providers: [{ providerId: "google-analytics", proof: "stored" }] } as const;
  /** Con la medición pedida, la observación trae también su medición antes de elegir. */
  const observedWithBefore = (overrides: Record<string, unknown>) =>
    observed({ cookielessIdentifier: { status: "measured", completedProofs: ["stored", "repeated"], providers: [] }, ...overrides });

  it("accepts an applied reading that carries its after-reject measurement when both were requested", () => {
    expect(observationIssues(observedWithBefore({ afterReject: applied({ cookielessIdentifier: AFTER_STORED }) }), BOTH_REQUESTED)).toEqual([]);
    expect(observationIssues(observedWithBefore({ afterReject: applied({ cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] } }) }), BOTH_REQUESTED))
      .toEqual([]);
  });

  it("requires the after-reject measurement in an applied reading when it was requested", () => {
    expect(observationIssues(observedWithBefore({ afterReject: applied() }), BOTH_REQUESTED)).toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects the after-reject measurement when it was not requested", () => {
    expect(observationIssues(observed({ afterReject: applied({ cookielessIdentifier: STORED }) }), REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
  });

  it("rejects proofs other than stored after rejecting, and the disabled status", () => {
    const repeated = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "repeated" }] };
    const both = { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "both" }] };
    expect(observationIssues(observedWithBefore({ afterReject: applied({ cookielessIdentifier: repeated }) }), BOTH_REQUESTED))
      .toEqual(["after_reject_cookieless_invalid"]);
    expect(observationIssues(observedWithBefore({ afterReject: applied({ cookielessIdentifier: both }) }), BOTH_REQUESTED))
      .toEqual(["after_reject_cookieless_invalid"]);
    expect(observationIssues(observedWithBefore({ afterReject: applied({ cookielessIdentifier: { status: "not_measured_disabled", completedProofs: [], providers: [] } }) }), BOTH_REQUESTED))
      .toEqual(["after_reject_cookieless_invalid"]);
  });

  it("rejects the field on a non-applied status", () => {
    expect(observationIssues(observedWithBefore({ afterReject: { status: "click_uncertain", cookielessIdentifier: STORED } }), BOTH_REQUESTED))
      .toEqual(["after_reject_shape_invalid"]);
  });
});

describe("loadHungThirdParty", () => {
  it("accepts the marker only on an observed, incomplete load", () => {
    expect(observationIssues(observed({ pageLoad: "incomplete", pendingRequestCount: 2, loadHungThirdParty: ["cdn.tracker.example"] }), NOT_REQUESTED)).toEqual([]);
  });

  it("rejects it on a complete load or with hosts that are not a closed list of host names", () => {
    const hung = { pageLoad: "incomplete", pendingRequestCount: 1 };
    expect(observationIssues(observed({ loadHungThirdParty: ["cdn.tracker.example"] }), NOT_REQUESTED)).toEqual(["observation_page_load_inconsistent"]);
    for (const hosts of [true, false, [], ["a.example", "a.example"], ["https://a.example/x"], ["a.example:8080"], ["a.example?q=1"], [1],
      ["a.example", "b.example", "c.example", "d.example", "e.example", "f.example"]]) {
      expect(observationIssues(observed({ ...hung, loadHungThirdParty: hosts }), NOT_REQUESTED)).toEqual(["observation_page_load_inconsistent"]);
    }
  });
});

