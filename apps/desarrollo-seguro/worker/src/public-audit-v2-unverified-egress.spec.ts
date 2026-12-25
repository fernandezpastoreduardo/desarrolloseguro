import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { observationIssues } from "./public-audit-v2-browser-observation-validator.js";
import { withUnverifiedEgress } from "./public-audit-v2-unverified-egress.js";

const cookieless = {
  status: "measured" as const, completedProofs: ["stored" as const, "repeated" as const],
  providers: [{ providerId: "synthetic-analytics", proof: "stored" as const }],
};

const observation: PublicAuditV2BrowserObservation = {
  status: "observed", failureCode: null, requestedHostname: "example.org", observedAt: "2026-12-16T10:00:00.000Z",
  pageLoad: "complete", pendingRequestCount: 0, cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0,
  cookielessIdentifier: cookieless,
  afterReject: {
    status: "applied", observedAt: "2026-12-16T10:00:05.000Z", pageLoad: "complete", pendingRequestCount: 0,
    cookies: [], webStorage: [], thirdPartyRequests: [], cookielessIdentifier: cookieless,
  },
};

describe("withUnverifiedEgress", () => {
  // El contrato del coordinador valida la observación ya marcada: una medición incoherente la tiraba entera.
  const valid = (result: PublicAuditV2BrowserObservation) =>
    observationIssues(result, { afterRejectRequested: true, cookielessRequested: true });
  const withCookieless = (measurement: typeof cookieless): PublicAuditV2BrowserObservation => ({
    ...observation,
    cookielessIdentifier: measurement,
    afterReject: { ...observation.afterReject!, status: "applied", cookielessIdentifier: {
      ...measurement, completedProofs: ["stored"],
    } } as PublicAuditV2BrowserObservation["afterReject"],
  });

  it("does not accept a cookieless measurement that saw nothing, before or after rejecting", () => {
    const result = withUnverifiedEgress(withCookieless({ ...cookieless, providers: [] }));

    const expected = { status: "not_measured_failed", completedProofs: [], providers: [] };
    expect(result.cookielessIdentifier).toEqual(expected);
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "incomplete", cookielessIdentifier: expected });
    expect(valid(result)).toEqual([]);
  });

  it("keeps the providers a cookieless measurement saw, with their proofs", () => {
    const result = withUnverifiedEgress(withCookieless(cookieless));

    expect(result.cookielessIdentifier).toEqual(cookieless);
    expect(valid(result)).toEqual([]);
  });

  it("leaves a failed observation untouched", () => {
    const failed: PublicAuditV2BrowserObservation = {
      ...observation, status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null,
    };

    expect(withUnverifiedEgress(failed)).toBe(failed);
  });
});
