import { describe, expect, it } from "vitest";
import type {
  PublicAuditDeterministicBaselineV1,
  PublicAuditDeterministicControlObservationV1 as Observation,
} from "./public-audit-deterministic-baseline-v1.js";
import { adaptPublicAuditBaselineToCaptureInputV2 } from "./public-audit-baseline-adapter-v2.js";

const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};
const T = "2026-12-15T10:00:05.000Z";

const ok = (controlId: Observation["controlId"], evidence: Observation["evidence"]): Observation =>
  ({ controlId, status: "observed", evidence, causeCode: null, missingFields: [] });
const down = (controlId: Observation["controlId"], causeCode: Observation["causeCode"]): Observation =>
  ({ controlId, status: "unknown", evidence: {}, causeCode, missingFields: [] });

function baseline(observations: Observation[]): PublicAuditDeterministicBaselineV1 {
  return {
    policyVersion: "public-audit-deterministic-baseline-v1", hostname: "example.org", observations,
    budget: { requestsCount: 4, bytesCount: 100, causeCode: null },
    coverage: { complete: true, controls: [] },
  };
}

const GOOD: Observation[] = [
  ok("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 1 }),
  ok("DS-TLS-01", { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3" }),
  ok("DS-HTTP-01", { statusCode: 200, redirectedToHttps: false, finalScheme: "https" }),
  ok("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false }),
];

describe("adaptPublicAuditBaselineToCaptureInputV2", () => {
  it("maps an observed baseline without adding or dropping facts", () => {
    expect(adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD), IDS, T)).toEqual({
      ...IDS, requestedHostname: "example.org", observedAt: T,
      dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 1, addressClass: "all_public" } },
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
      http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
      headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false } },
    });
  });

  it("records an invalid certificate as evidence, not as a missing measurement", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-TLS-01"
      ? ok("DS-TLS-01", { certificateValid: false, hostnameMatches: false, protocol: "TLSv1.2" }) : row)), IDS, T);
    expect(input.tls).toEqual({ state: "observed", evidence: { protocol: "TLSv1.2", certificate: "invalid", hostnameMatch: "mismatch" } });
  });

  it("classifies the worker's own failures as not measured and keeps them apart from domain evidence", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline([
      down("DS-DNS-01", "request_timeout"), down("DS-TLS-01", "analysis_budget_exceeded"),
      down("DS-HTTP-01", "connection_failed"), down("DS-HDR-01", "request_aborted"),
    ]), IDS, T);
    expect([input.dns, input.tls, input.http, input.headers]).toEqual([
      { state: "unavailable", cause: "capture_timeout" },
      { state: "unavailable", cause: "capture_budget_exceeded" },
      { state: "unavailable", cause: "http_metadata_unavailable" },
      { state: "unavailable", cause: "capture_timeout" },
    ]);
  });

  it("records a redirect to another registrable site without following it and refuses to attribute headers to it", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: "example.org", finalHostname: "shop.example.net", statusCode: 301,
          fromHostname: "example.org", toHostname: "shop.example.net", canonicalHostname: "shop.example.net" },
      }) : row)), IDS, T);
    expect(input.http).toEqual({ state: "observed", evidence: { statusCode: 301, redirect: { toHostname: "shop.example.net", toScheme: "https" }, destinationStatusCode: 200 } });
    expect(input.headers).toEqual({ state: "unavailable", cause: "headers_redirect_response_not_attributable" });
  });

  it("attributes the measured headers of the canonical www alias the header probe followed", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 301,
          fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: "www.example.org" },
      }) : row)), IDS, T);
    expect(input.headers).toEqual({
      state: "observed",
      evidence: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false },
    });
  });

  it("carries the host and status of the response the headers came from, and the destination status of the hop", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 301,
          fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: "www.example.org" },
      }) : row.controlId === "DS-HDR-01"
        ? ok("DS-HDR-01", { ...row.evidence, headersResponseHostname: "www.example.org", headersResponseStatusCode: 200 })
        : row)), IDS, T);
    expect(input.http).toMatchObject({ evidence: { statusCode: 301, destinationStatusCode: 200 } });
    expect(input.headers).toMatchObject({
      state: "observed", evidence: { responseOrigin: { hostname: "www.example.org", statusCode: 200 } },
    });
  });

  it.each([
    ["example.org", "shop.example.org"],
    ["example.org", "www.example.org"],
  ])("attributes the headers of a same-site redirect from %s to %s that the header probe followed", (from, to) => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: from, finalHostname: to, statusCode: 301,
          fromHostname: from, toHostname: to, canonicalHostname: null },
      }) : row)), IDS, T);
    expect(input.headers).toEqual({
      state: "observed",
      evidence: { hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false },
    });
  });

  it.each([
    ["example.org", "example.org.evil.net"],
    ["example.org", "example.net"],
  ])("does not attribute a redirect from %s to another registrable site %s", (from, to) => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: from, finalHostname: to, statusCode: 301,
          fromHostname: from, toHostname: to, canonicalHostname: null },
      }) : row)), IDS, T);
    expect(input.headers).toEqual({ state: "unavailable", cause: "headers_redirect_response_not_attributable" });
  });

  it("treats non-public addresses as blocked and incoherent redirects as inconsistent", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => {
      if (row.controlId === "DS-DNS-01") return ok("DS-DNS-01", { addressClass: "private" as never, aRecordCount: 1, aaaaRecordCount: 0 });
      if (row.controlId === "DS-HTTP-01") return ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 200,
          fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: null },
      });
      return row;
    })), IDS, T);
    expect(input.dns).toEqual({ state: "unavailable", cause: "dns_resolution_blocked" });
    expect(input.http).toEqual({ state: "unavailable", cause: "redirect_metadata_inconsistent" });
  });

  it("publishes an answer set with no routable address as a measured non-public DNS fact", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) =>
      row.controlId === "DS-DNS-01" ? ok("DS-DNS-01", { addressClass: "reserved" as never, aRecordCount: 2, aaaaRecordCount: 1 }) : row)), IDS, T);
    expect(input.dns).toEqual({ state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "contains_non_public" } });
  });

  describe("headers probe causes", () => {
    const withHeaders = (row: Observation) => adaptPublicAuditBaselineToCaptureInputV2(
      baseline(GOOD.map((item) => item.controlId === "DS-HDR-01" ? row : item)), IDS, T,
    ).headers;

    it.each([
      ["dns_resolution_failed", "headers_dns_resolution_failed"],
      ["connection_failed", "headers_connection_failed"],
      ["broker_failed", "headers_broker_failed"],
      ["https_request_failed", "headers_https_request_failed"],
      ["http_request_failed", "headers_http_request_failed"],
      ["invalid_http_response", "headers_invalid_http_response"],
      ["response_size_limit_exceeded", "headers_response_size_limit_exceeded"],
      ["redirect_limit_exceeded", "headers_redirect_limit_exceeded"],
      ["redirect_origin_not_allowlisted", "headers_redirect_origin_not_observed"],
      ["redirect_path_not_allowlisted", "headers_redirect_path_not_observed"],
      ["tls_certificate_invalid", "headers_tls_certificate_invalid"],
      ["tls_handshake_failed", "headers_tls_handshake_failed"],
      ["transport_failed", "headers_transport_failed"],
      ["required_evidence_missing", "headers_required_evidence_missing"],
    ] as const)("publishes the real probe code %s as %s", (code, cause) => {
      expect(withHeaders(down("DS-HDR-01", code as Observation["causeCode"]))).toEqual({ state: "unavailable", cause });
    });

    it("keeps the worker's own failures on their existing causes", () => {
      expect(withHeaders(down("DS-HDR-01", "request_timeout"))).toEqual({ state: "unavailable", cause: "capture_timeout" });
      expect(withHeaders(down("DS-HDR-01", "analysis_budget_exceeded"))).toEqual({ state: "unavailable", cause: "capture_budget_exceeded" });
    });

    it("keeps a failed probe's own cause over the redirect of the recorded response", () => {
      const redirected = baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
        ? ok("DS-HTTP-01", {
          statusCode: 200, redirectedToHttps: true, finalScheme: "https",
          redirect: { requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 301,
            fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: "www.example.org" },
        })
        : row.controlId === "DS-HDR-01" ? down("DS-HDR-01", "redirect_path_not_allowlisted") : row));
      expect(adaptPublicAuditBaselineToCaptureInputV2(redirected, IDS, T).headers)
        .toEqual({ state: "unavailable", cause: "headers_redirect_path_not_observed" });
    });

    it("keeps the legacy cause only when no real cause is known", () => {
      expect(withHeaders(down("DS-HDR-01", null))).toEqual({ state: "unavailable", cause: "headers_metadata_unavailable" });
      expect(withHeaders(ok("DS-HDR-01", { finalScheme: "http", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true })))
        .toEqual({ state: "unavailable", cause: "headers_metadata_unavailable" });
      const missing = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.filter((row) => row.controlId !== "DS-HDR-01")), IDS, T);
      expect(missing.headers).toEqual({ state: "unavailable", cause: "headers_metadata_unavailable" });
    });

    it("never maps a TLS probe code of another source onto the headers source", () => {
      expect(adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-TLS-01"
        ? down("DS-TLS-01", "tls_handshake_failed") : row)), IDS, T).tls)
        .toEqual({ state: "unavailable", cause: "tls_metadata_unavailable" });
    });
  });
});
