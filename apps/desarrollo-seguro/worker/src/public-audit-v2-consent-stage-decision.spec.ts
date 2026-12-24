import { describe, expect, it, vi } from "vitest";
import type { PassiveCookiePolicyResult } from "./public-audit-v2-cookie-policy-passive-record.js";
import { decideConsentStageFromLoads } from "./public-audit-v2-consent-stage-decision.js";
import { consentStageLoadOf } from "./public-audit-v2-consent-stage-loads.js";
import type { ConsentStagePublicationLoad } from "./public-audit-v2-consent-stage-publication-types.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const SNAPSHOT: PublicAuditV2NoticeSnapshot = { truncation: null, tcfApiPresent: false, scopes: [{ kind: "document", nodes: [] }] };
const LINKS = [
  { href: "https://example.org/politica-cookies", text: "Política de cookies", location: "footer" as const },
  { href: "https://cmp.example.net/cookies", text: "Cookies", location: "notice" as const },
];

function load(policyLinks?: typeof LINKS): ConsentStagePublicationLoad {
  const browser = {
    status: "observed", failureCode: null, requestedHostname: "example.org", pageLoad: "complete", pendingRequestCount: 0,
    observedAt: "2026-12-22T10:00:04.000Z", cookies: [], webStorage: [], thirdPartyRequests: [], discardedEntries: 0, unreadEntries: 0,
    consentStageCapture: { snapshot: SNAPSHOT, controlNodes: [{ role: "button", text: "Rechazar" }], ...(policyLinks === undefined ? {} : { policyLinks }) },
  } as PublicAuditV2BrowserObservation;
  return consentStageLoadOf(browser);
}

const READ: PassiveCookiePolicyResult = {
  status: "read",
  source: { priority: 2, cmpId: null, tieBreak: false, otherCandidatesCount: 0 },
  declarations: [{ name: "_ga", category: "analytics" }],
  technicalNames: [],
  declaredCount: 1,
  textSha256: "b".repeat(64),
} as PassiveCookiePolicyResult;

describe("decideConsentStageFromLoads (T2b, tarea 3b-5b)", () => {
  it("reads the policy with the links of the first load and decides", async () => {
    const readCookiePolicy = vi.fn(async () => READ);
    const { code } = await decideConsentStageFromLoads({ loads: [load(LINKS), load()], siteHostname: "example.org", readCookiePolicy, recognizer: INTEGRATED_TRACKER_COOKIE_RECOGNIZER });
    expect(code).toBe("decided");
    expect(readCookiePolicy).toHaveBeenCalledWith({ siteHostname: "example.org", links: LINKS });
  });

  it("reads with no candidates when the links were not captured (absent = not read)", async () => {
    const readCookiePolicy = vi.fn(async (): Promise<PassiveCookiePolicyResult> => ({ status: "not_read", reason: "not_found" }));
    const { code } = await decideConsentStageFromLoads({ loads: [load(), load()], siteHostname: "example.org", readCookiePolicy, recognizer: INTEGRATED_TRACKER_COOKIE_RECOGNIZER });
    expect(code).toBe("decided");
    expect(readCookiePolicy).toHaveBeenCalledWith({ siteHostname: "example.org", links: [] });
  });

  it("reports policy_failed when the reader throws, without the error text", async () => {
    const readCookiePolicy = vi.fn(async (): Promise<PassiveCookiePolicyResult> => { throw new Error("secret page detail"); });
    const { code } = await decideConsentStageFromLoads({ loads: [load(LINKS), load()], siteHostname: "example.org", readCookiePolicy, recognizer: INTEGRATED_TRACKER_COOKIE_RECOGNIZER });
    expect(code).toBe("policy_failed");
    expect(code).not.toContain("secret");
  });
});
