import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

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

const SITE = "example.org";
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

/** Browser facts observed before any choice: one curated analytics cookie set by a third party. */
function browserWithAnalyticsCookie() {
  return annotateBrowserObservationWithRecognition({
    observedAt: T,
    pageLoad: "complete",
    cookies: [{ name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" }],
    webStorage: [],
    thirdPartyRequests: [],
  }, SITE, CATALOG);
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

describe("assemblePublicAuditBaselineAggregateV2 legal finding (regla A)", () => {
  it("publishes an accredited legal violation with its consequence, source and grouped fact, unscored and capped at 50", () => {
    const { run, report } = aggregate(capture({ browser: browserWithAnalyticsCookie() }));

    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.status).toBe("incomplete");
    expect(report.score).toMatchObject({ state: "not_evaluable", value: null });
    const legal = report.findings.filter(({ classification }) => classification === "legal");
    expect(legal).toHaveLength(1);
    expect(legal[0]).toMatchObject({
      findingCode: "tracking_storage_before_choice", status: "accredited", severity: "grave", certainty: "confirmed",
      sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
    });
    expect(report.legalConsequences).toEqual([expect.objectContaining({ findingId: legal[0]!.findingId })]);
    expect(report.sources.map(({ sourceRef }) => sourceRef)).toContain("es-lssi");
    expect(run.sources.map(({ sourceRef }) => sourceRef)).toEqual(["es-lssi"]);
    expect(report.factGroups).toEqual(expect.arrayContaining([expect.objectContaining({
      causalRuleRef: "tracker_storage_before_choice_v1", findingIds: [legal[0]!.findingId],
    })]));
    expect(report.score.severityCaps).toEqual([expect.objectContaining({ severity: "grave", maximum: 50 })]);
  });

  it("keeps the technical summary and no legal source when no curated non-necessary row exists", () => {
    const { run, report } = aggregate(capture({ browser: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true } }));

    expect(report.findings.filter(({ classification }) => classification === "legal")).toEqual([]);
    expect(report.legalConsequences).toEqual([]);
    expect(report.sources).toEqual([]);
    expect(run.sources).toEqual([]);
    // The reference capture has no CSP, so only the technical header finding is accredited.
    expect(report.summaryCode).toBe("accredited_findings");
  });

  it("does not accredit an unrecognized cookie even when the browser observed it", () => {
    const unrecognized = annotateBrowserObservationWithRecognition({
      observedAt: T,
      pageLoad: "complete",
      cookies: [{ name: "lang", domain: SITE, secure: true, httpOnly: false, sameSite: "lax", session: true, setBy: "unknown" }],
      webStorage: [], thirdPartyRequests: [],
    }, SITE, CATALOG);
    const { report } = aggregate(capture({ browser: unrecognized }));
    expect(report.findings.map(({ classification }) => classification)).not.toContain("legal");
    expect(report.summaryCode).not.toBe("confirmed_legal_violation");
  });

  it("keeps the technical finding in the same report as the legal one", () => {
    const { report } = aggregate(capture({
      browser: browserWithAnalyticsCookie(),
      tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "expired", hostnameMatch: "match" } },
    }));
    expect(report.findings.map(({ findingCode }) => findingCode).sort()).toEqual([
      "security_header_csp_absent", "tls_certificate_expired", "tracking_storage_before_choice",
    ]);
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.factGroups).toHaveLength(3);
  });
});

