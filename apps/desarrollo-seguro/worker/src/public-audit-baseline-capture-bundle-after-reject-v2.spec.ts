import { describe, expect, it } from "vitest";
import { createPublicAuditBaselineCaptureBundleV2, type PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174040",
  runId: "123e4567-e89b-42d3-a456-426614174041",
  requestId: "123e4567-e89b-42d3-a456-426614174042",
};
const BASELINE_AT = "2026-12-16T10:00:02.000Z";
const AFTER_CLICK_AT = "2026-12-16T10:00:04.000Z";
const SITE = "example.org";

const cookie = (name: string, domain: string) => ({
  name, domain, secure: true, httpOnly: false, sameSite: "lax" as const, session: true, setBy: "unknown" as const,
  firstParty: domain === SITE, recognition: null,
});

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: BASELINE_AT,
    dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: { browserLoadComplete: true, cookies: [cookie("baseline", SITE)], webStorage: [], thirdPartyRequests: [] },
    ...overrides,
  };
}

function phases(input: PublicAuditBaselineCaptureInputV2) {
  return createPublicAuditBaselineCaptureBundleV2(input).deterministicFacts.branches[0].phases;
}

describe("createPublicAuditBaselineCaptureBundleV2 with the rejected phase (paso 2b-ii)", () => {
  it("without a post-click reading the rejected phase stays unreached and carries no browser facts", () => {
    const rejected = phases(capture())[1]!;
    expect(rejected.phase).toBe("rejected");
    expect(rejected.checkpoints).toEqual([expect.objectContaining({ checkpoint: "after_action", status: "incomplete", observedAt: null })]);
    expect(rejected.cookies).toEqual([]);
  });

  it("with a post-click reading the after_action checkpoint is complete and carries its own instant and facts", () => {
    const rejected = phases(capture({
      browserAfterReject: {
        browserLoadComplete: true, observedAt: AFTER_CLICK_AT,
        cookies: [cookie("_sad", "ads.example.net")], webStorage: [],
        thirdPartyRequests: [{
          hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed",
          hasIdentifierParam: false, recognition: null,
        }],
      },
    }))[1]!;

    expect(rejected.checkpoints).toEqual([expect.objectContaining({
      checkpoint: "after_action", status: "complete", observedAt: AFTER_CLICK_AT, causeCode: null,
    })]);
    expect(rejected.browserLoadComplete).toBe(true);
    expect(rejected.cookies).toEqual([expect.objectContaining({ name: "_sad", observedAt: AFTER_CLICK_AT })]);
    expect(rejected.thirdPartyRequests).toEqual([expect.objectContaining({ hostname: "ads.example.net", observedAt: AFTER_CLICK_AT })]);
    // Network, DNS, TLS and headers are not measured after the click: their sources stay incomplete with the unreached cause.
    expect(rejected.sources).toEqual({ network: "incomplete", dns: "incomplete", tls: "incomplete", headers: "incomplete" });
  });

  it("keeps the incomplete post-click load as browserLoadComplete false", () => {
    const rejected = phases(capture({
      browserAfterReject: { browserLoadComplete: false, observedAt: AFTER_CLICK_AT, cookies: [], webStorage: [], thirdPartyRequests: [] },
    }))[1]!;
    expect(rejected.browserLoadComplete).toBe(false);
  });

  it("refuses post-click facts without a baseline checkpoint (a caller error, never a silent drop)", () => {
    expect(() => phases(capture({
      browser: undefined,
      http: { state: "unavailable", cause: "http_metadata_unavailable" },
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
      browserAfterReject: { browserLoadComplete: true, observedAt: AFTER_CLICK_AT, cookies: [], webStorage: [], thirdPartyRequests: [] },
    }))).toThrow("public_audit_baseline_browser_without_initial_checkpoint");
  });
});
