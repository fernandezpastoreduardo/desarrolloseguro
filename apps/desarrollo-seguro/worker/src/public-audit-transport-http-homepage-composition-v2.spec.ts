import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditDeterministicBaselineV1, PublicAuditDeterministicControlObservationV1 as Observation } from "./public-audit-deterministic-baseline-v1.js";
import { buildTransportHttpHomepageFactV2 } from "./public-audit-transport-http-homepage-fact-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};

const ok = (controlId: Observation["controlId"], evidence: Observation["evidence"]): Observation =>
  ({ controlId, status: "observed", evidence, causeCode: null, missingFields: [] });

function baseline(http: Observation["evidence"] | undefined): PublicAuditDeterministicBaselineV1 {
  const observations: Observation[] = [
    ok("DS-DNS-01", { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 1 }),
    ok("DS-TLS-01", { certificateValid: true, hostnameMatches: true, protocol: "TLSv1.3" }),
    http === undefined
      ? { controlId: "DS-HTTP-01", status: "unknown", evidence: {}, causeCode: "connection_failed", missingFields: [] }
      : ok("DS-HTTP-01", http),
    ok("DS-HDR-01", { finalScheme: "https", hsts: true, nosniff: true, frameProtection: false, referrerPolicy: true, csp: false }),
  ];
  return {
    policyVersion: "public-audit-deterministic-baseline-v1", hostname: "example.org", observations,
    budget: { requestsCount: 4, bytesCount: 100, causeCode: null },
    coverage: { complete: true, controls: [] },
  };
}

/** Portada por HTTPS completa: la captura de navegación no cambia por el hecho de transporte. */
const capture: PublicAuditBaselineCaptureInputV2 = {
  ...IDS, requestedHostname: "example.org", observedAt: T,
  dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
  tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
  http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
  headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
};

const aggregateInput = (transportHttpHomepage?: readonly unknown[]) => ({
  capture,
  reportId: randomUUID(),
  startedAt: "2026-12-15T10:00:00.000Z",
  completedAt: "2026-12-15T10:00:10.000Z",
  createId: randomUUID,
  ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
});

describe("buildTransportHttpHomepageFactV2", () => {
  const observedAt = T;
  const evidenceRef = "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

  it("turns a DS-HTTP-01 answer over plain http into the transport fact", () => {
    expect(buildTransportHttpHomepageFactV2({
      baseline: baseline({ finalScheme: "http", statusCode: 200, redirectedToHttps: false }), evidenceRef, observedAt,
    })).toEqual([{
      kind: "transport_http_homepage", evidenceRef, hostname: "example.org", phase: "before_consent",
      checkpoint: "initial", observedAt, scheme: "http", statusCode: 200,
    }]);
  });

  it("publishes the first answer of a redirect to https, marked as such (control C3)", () => {
    expect(buildTransportHttpHomepageFactV2({
      baseline: baseline({ finalScheme: "https", statusCode: 200, redirectedToHttps: true, upgradeStatusCode: 301 }), evidenceRef, observedAt,
    })).toEqual([{
      kind: "transport_http_homepage", evidenceRef, hostname: "example.org", phase: "before_consent",
      checkpoint: "initial", observedAt, scheme: "http", statusCode: 301, redirectsToHttps: true,
    }]);
  });

  it("builds nothing when the probe measured HTTPS or did not measure HTTP", () => {
    expect(buildTransportHttpHomepageFactV2({
      baseline: baseline({ finalScheme: "https", statusCode: 200, redirectedToHttps: true }), evidenceRef, observedAt,
    })).toEqual([]);
    expect(buildTransportHttpHomepageFactV2({ baseline: baseline(undefined), evidenceRef, observedAt })).toEqual([]);
  });
});

describe("transport_http_homepage in the run (flag off by default)", () => {
  it("leaves the run and the report unchanged when no fact is supplied", () => {
    const { run } = assemblePublicAuditBaselineAggregateV2(aggregateInput());
    expect(run.deterministicMeasurements.evidence.some(({ kind }) => kind === "transport_http_homepage")).toBe(false);
  });
});

describe("transport_http_homepage in the run (flag on)", () => {
  it("composes the measured plain-http homepage into the validated run without touching the capture", () => {
    const fact = buildTransportHttpHomepageFactV2({
      baseline: baseline({ finalScheme: "http", statusCode: 200, redirectedToHttps: false }),
      evidenceRef: "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", observedAt: T,
    });
    const { run, captureFacts, report } = assemblePublicAuditBaselineAggregateV2(aggregateInput(fact));

    expect(run.deterministicMeasurements.evidence.filter(({ kind }) => kind === "transport_http_homepage")).toEqual(fact);
    // La captura de navegación y los hechos de captura quedan como estaban: el hecho no entra en el bundle.
    expect(JSON.stringify(captureFacts)).not.toContain("transport_http_homepage");
    expect(report.status).toBe("incomplete");
  });

  it("rejects a fact that belongs to another host", () => {
    const [fact] = buildTransportHttpHomepageFactV2({
      baseline: baseline({ finalScheme: "http", statusCode: 200, redirectedToHttps: false }),
      evidenceRef: "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", observedAt: T,
    });
    expect(() => assemblePublicAuditBaselineAggregateV2(aggregateInput([{ ...fact!, hostname: "other.example" }]))).toThrow();
  });
});
