import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { buildTransportHstsPolicyFactV2 } from "./public-audit-transport-hsts-policy-fact-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174050",
  runId: "123e4567-e89b-42d3-a456-426614174051",
  requestId: "123e4567-e89b-42d3-a456-426614174052",
};

function capture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
  };
}

function aggregate(transportHttpHomepage?: readonly unknown[]) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(),
    ...(transportHttpHomepage === undefined ? {} : { transportHttpHomepage }),
    reportId: randomUUID(),
    startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z",
    createId: randomUUID,
  });
}

const activePolicy = { state: "active" as const, maxAgeSeconds: 31536000, includeSubDomains: true };

describe("buildTransportHstsPolicyFactV2 (HSTS-2)", () => {
  it("builds the active fact from the https probe policy", () => {
    expect(buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T }))
      .toMatchObject({ kind: "transport_hsts_policy", state: "active", maxAgeSeconds: 31536000, includeSubDomains: true });
  });

  it("builds not_observed with null policy fields", () => {
    expect(buildTransportHstsPolicyFactV2({ policy: { state: "not_observed" }, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T }))
      .toMatchObject({ state: "not_observed", maxAgeSeconds: null, includeSubDomains: null });
  });
});

describe("assemblePublicAuditBaselineAggregateV2: transport_hsts_policy", () => {
  it("publishes the HSTS row with the run's host when the fact is passed", () => {
    const fact = buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "example.org", evidenceRef: randomUUID(), observedAt: T });
    const { report } = aggregate([fact]);
    expect(report.evidence).toContainEqual(expect.objectContaining({
      type: "transport_hsts_policy", hostname: "example.org", state: "active", maxAgeSeconds: 31536000, includeSubDomains: true,
    }));
  });

  it("publishes no HSTS row when the flag is off", () => {
    const { report } = aggregate();
    expect(report.evidence.map(({ type }) => type)).not.toContain("transport_hsts_policy");
  });

  it("rejects an HSTS fact for another host", () => {
    const foreign = buildTransportHstsPolicyFactV2({ policy: activePolicy, hostname: "other.example", evidenceRef: randomUUID(), observedAt: T });
    expect(() => aggregate([foreign])).toThrow();
  });
});
