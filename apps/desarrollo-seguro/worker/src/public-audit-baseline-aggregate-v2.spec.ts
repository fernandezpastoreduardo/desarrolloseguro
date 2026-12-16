import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    ...overrides,
  };
}

function aggregate(input: PublicAuditBaselineCaptureInputV2) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
  });
}

describe("assemblePublicAuditBaselineAggregateV2", () => {
  it("publishes an observed baseline as an incomplete, unscored report with evidence for all four controls", () => {
    const { run, report, captureFacts } = aggregate(capture());

    expect(report).toMatchObject({
      status: "incomplete", finalHostname: "example.org", finalScheme: "https",
      score: { state: "not_evaluable", value: null },
    });
    expect(captureFacts.captureComplete).toBe(false);
    const observed = run.deterministicMeasurements.observations
      .filter(({ phase, status }) => phase === "before_consent" && status === "observed")
      .map(({ controlId }) => controlId).sort();
    expect(observed).toEqual(["DS-DNS-01", "DS-HDR-01", "DS-HTTP-01", "DS-TLS-01"]);
    expect(report.coverage.unobserved.map(({ controlId }) => controlId)).toEqual(["DS-CONSENT-01"]);
  });

  it("records an unreachable source as not measured with its cause instead of inventing evidence", () => {
    const { run, report } = aggregate(capture({ tls: { state: "unavailable", cause: "tls_metadata_unavailable" } }));

    const tls = run.deterministicMeasurements.observations.find(({ controlId, phase }) =>
      controlId === "DS-TLS-01" && phase === "before_consent");
    expect(tls).toMatchObject({ status: "unknown", outcome: "inconclusive", causeCode: "tls_metadata_unavailable" });
    expect(report.score.state).toBe("not_evaluable");
    expect(JSON.stringify(report)).not.toContain("secret");
  });

  it("keeps a redirect response as an unfollowed observation of the requested document", () => {
    const { run } = aggregate(capture({
      http: { state: "observed", evidence: { statusCode: 301, redirect: { toHostname: "www.example.org", toScheme: "https" } } },
    }));
    expect(run.navigationEvents.requestedNavigations[0]).toMatchObject({ requestedDocumentStatusCode: 301 });
  });

  it("handles a domain that never answered over HTTPS", () => {
    const { run, report } = aggregate(capture({
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "http_metadata_unavailable" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
    }));
    expect(run).toMatchObject({ status: "incomplete", finalHostname: null, finalScheme: null });
    expect(report.status).toBe("incomplete");
  });

  it("keeps the DNS evidence of a domain that resolves but never answers over HTTPS", () => {
    const { run, report } = aggregate(capture({
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "http_metadata_unavailable" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
    }));
    const observed = run.deterministicMeasurements.observations
      .filter(({ phase, status }) => phase === "before_consent" && status === "observed").map(({ controlId }) => controlId);
    expect(report.status).toBe("incomplete");
    expect(observed).toEqual([]);
    expect(run.deterministicMeasurements.evidence.filter(({ kind }) => kind === "dns")).toHaveLength(2);
  });
});
