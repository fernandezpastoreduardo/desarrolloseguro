import { describe, expect, it } from "vitest";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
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
  it("never leaves a cookieless measurement as measured and keeps the providers it saw, before and after rejecting", () => {
    const expected = { ...cookieless, status: "not_measured_failed" };

    const result = withUnverifiedEgress(observation);

    expect(result.cookielessIdentifier).toEqual(expected);
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "incomplete", cookielessIdentifier: expected });
  });

  it("leaves a failed observation untouched", () => {
    const failed: PublicAuditV2BrowserObservation = {
      ...observation, status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null,
    };

    expect(withUnverifiedEgress(failed)).toBe(failed);
  });
});
