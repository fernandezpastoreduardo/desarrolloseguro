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

  it("records a same-domain redirect without following it and refuses to attribute headers to it", () => {
    const input = adaptPublicAuditBaselineToCaptureInputV2(baseline(GOOD.map((row) => row.controlId === "DS-HTTP-01"
      ? ok("DS-HTTP-01", {
        statusCode: 200, redirectedToHttps: true, finalScheme: "https",
        redirect: { requestedHostname: "example.org", finalHostname: "www.example.org", statusCode: 301,
          fromHostname: "example.org", toHostname: "www.example.org", canonicalHostname: "www.example.org" },
      }) : row)), IDS, T);
    expect(input.http).toEqual({ state: "observed", evidence: { statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" } } });
    expect(input.headers).toEqual({ state: "unavailable", cause: "headers_metadata_unavailable" });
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
});
