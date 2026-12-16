import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { parsePublicAuditPublishedEvidenceV1 } from "@desarrolloseguro/core";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import {
  createPublicAuditBaselineCaptureBundleV2,
  type PublicAuditBaselineCaptureInputV2,
} from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditBrowserAnnotatedFactsV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Recorrido de los hechos de navegador antes de la elección: observación anotada -> bundle de captura ->
 * mediciones deterministas -> evidencia publicada -> parser estricto de core. El reconocimiento no se pierde en
 * ninguna etapa; la versión del catálogo solo aparece en la medición interna.
 */

const T = "2026-12-16T10:00:05.000Z";
const START = "2026-12-16T10:00:00.000Z";
const END = "2026-12-16T10:00:10.000Z";
const SITE = "example.org";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
};
const CATALOG_VERSION = "synthetic-catalog-v1";

const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads",
    provider: "Synthetic Ads",
    category: "advertising",
    hostnames: ["ads.example.net"],
    cookieNames: ["_sad"],
    firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs",
    reviewedAt: "2026-12-16",
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: CATALOG_VERSION,
});

function annotatedBrowser(): PublicAuditBrowserAnnotatedFactsV2 {
  return annotateBrowserObservationWithRecognition({
    observedAt: T,
    cookies: [
      { name: "_sad", domain: "ads.example.net", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" },
      { name: "session", domain: SITE, secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
    ],
    webStorage: [{ storageKind: "local_storage", keyName: "consent-state", hostname: SITE }],
    thirdPartyRequests: [
      { hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
      { hostname: "ads.example.net", resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ],
  }, SITE, CATALOG);
}

function baselineCapture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    ...overrides,
  };
}

describe("browser before-choice facts across the capture pipeline", () => {
  it("keeps the recognition of the browser rows from the baseline bundle into the measurements and the published evidence", () => {
    const aggregate = assemblePublicAuditBaselineAggregateV2({
      capture: baselineCapture({ browser: annotatedBrowser() }),
      reportId: randomUUID(), startedAt: START, completedAt: END, createId: randomUUID,
    });

    const measured = aggregate.run.deterministicMeasurements.evidence;
    const measuredCookies = measured.filter((row) => row.kind === "cookie");
    const measuredStorage = measured.filter((row) => row.kind === "web_storage");
    const measuredRequests = measured.filter((row) => row.kind === "third_party_request");
    // Both consent branches receive the same baseline snapshot; identical requests remain distinct events.
    expect(measuredCookies).toHaveLength(4);
    expect(measuredStorage).toHaveLength(2);
    expect(measuredRequests).toHaveLength(4);
    expect(measuredCookies.filter((row) => row.branch === "reject")).toEqual([
      expect.objectContaining({
        kind: "cookie", phase: "before_consent", checkpoint: "initial", hostname: "ads.example.net", observedAt: T,
        firstParty: false,
        recognition: { catalogVersion: CATALOG_VERSION, origin: "curated", providerId: "synthetic-ads", category: "advertising" },
      }),
      expect.objectContaining({
        kind: "cookie", hostname: SITE, firstParty: true, recognition: null,
      }),
    ]);
    expect(new Set(measured.map(({ evidenceRef }) => evidenceRef)).size).toBe(measured.length);

    const published = aggregate.report.evidence;
    const publishedCookie = published.find((row) => row.type === "cookie" && row.hostname === "ads.example.net");
    expect(publishedCookie).toMatchObject({
      type: "cookie", name: "_sad", firstParty: false, sameSite: "none",
      recognition: { origin: "curated", providerId: "synthetic-ads", category: "advertising" },
    });
    expect(publishedCookie).not.toHaveProperty("recognition.catalogVersion");
    expect(published.filter((row) => row.type === "third_party_request")).toHaveLength(4);
    expect(published.filter((row) => row.type === "web_storage")).toEqual([
      expect.objectContaining({ keyName: "consent-state", recognition: null }),
      expect.objectContaining({ keyName: "consent-state", recognition: null }),
    ]);
    expect(JSON.stringify(published)).not.toContain(CATALOG_VERSION);

    // The strict core parser accepts the published rows unchanged.
    const reparsed = parsePublicAuditPublishedEvidenceV1({
      evidence: published, dataFlows: [], recipientObservationStatus: "unknown", sourceRefs: [],
    });
    expect(reparsed.evidence).toEqual(published);
  });

  it("places the browser lists in the before_consent phase of both branches and freezes them", () => {
    const bundle = createPublicAuditBaselineCaptureBundleV2(baselineCapture({ browser: annotatedBrowser() }));

    for (const branch of bundle.deterministicFacts.branches) {
      const [baseline, ...unreached] = branch.phases;
      expect(baseline!.phase).toBe("before_consent");
      expect(baseline!.cookies.map(({ observedAt }) => observedAt)).toEqual([T, T]);
      expect(baseline!.webStorage).toHaveLength(1);
      expect(baseline!.thirdPartyRequests).toHaveLength(2);
      for (const phase of unreached) {
        expect(phase.cookies).toEqual([]);
        expect(phase.webStorage).toEqual([]);
        expect(phase.thirdPartyRequests).toEqual([]);
      }
    }
    expect(Object.isFrozen(bundle.deterministicFacts.branches[0]!.phases[0]!.cookies)).toBe(true);
    expect(Object.isFrozen(bundle.deterministicFacts.branches[0]!.phases[0]!.cookies[0]!.recognition)).toBe(true);
  });

  it("leaves the browser lists empty (not observed) when no baseline source answered", () => {
    const bundle = createPublicAuditBaselineCaptureBundleV2(baselineCapture({
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "capture_observation_incomplete" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
    }));
    for (const branch of bundle.deterministicFacts.branches) {
      expect(branch.phases[0]!.cookies).toEqual([]);
    }
  });

  it("refuses browser lists when the baseline checkpoint has no observed time", () => {
    expect(() => createPublicAuditBaselineCaptureBundleV2(baselineCapture({
      dns: { state: "unavailable", cause: "dns_metadata_unavailable" },
      tls: { state: "unavailable", cause: "tls_metadata_unavailable" },
      http: { state: "unavailable", cause: "capture_observation_incomplete" },
      headers: { state: "unavailable", cause: "headers_metadata_unavailable" },
      browser: annotatedBrowser(),
    }))).toThrow("public_audit_baseline_browser_without_initial_checkpoint");
  });
});
