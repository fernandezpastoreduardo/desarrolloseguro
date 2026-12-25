import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditBrowserAnnotatedFactsV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Agregado V2 real con hechos de navegador antes de la elección y hallazgo legal `tracking_storage_before_choice`.
 * Lo consumen los tests de core, web y API (`apps/desarrollo-seguro/test-fixtures`). Las mismas entradas deben producir
 * el mismo JSON: si cambia el pipeline, regenéralo con `DS_REGENERATE_PUBLIC_AUDIT_FIXTURES=1` y revisa el diff.
 */

const FIXTURE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate-single-score.json", import.meta.url);
const START = "2026-12-16T10:00:00.000Z";
const END = "2026-12-16T10:00:10.000Z";
const OBSERVED_AT = "2026-12-16T10:00:05.000Z";
const SITE = "example.org";
const THIRD_PARTY = "ads.example.net";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  reportId: "123e4567-e89b-42d3-a456-426614174033",
};

const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads",
    provider: "Synthetic Ads",
    category: "advertising",
    hostnames: [THIRD_PARTY],
    cookieNames: ["_sad"],
    firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs",
    sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

function annotatedBrowser(): PublicAuditBrowserAnnotatedFactsV2 {
  return annotateBrowserObservationWithRecognition({
    observedAt: OBSERVED_AT,
    pageLoad: "complete",
    cookies: [
      { name: "_sad", domain: THIRD_PARTY, secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" },
      { name: "session", domain: SITE, secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
    ],
    webStorage: [
      { storageKind: "local_storage", keyName: "consent-state", hostname: SITE },
      { storageKind: "indexed_db", keyName: "synthetic-id", hostname: THIRD_PARTY },
    ],
    thirdPartyRequests: [
      { hostname: THIRD_PARTY, resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
      { hostname: THIRD_PARTY, resourceType: "script", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ],
  }, SITE, CATALOG);
}

function baselineCapture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: OBSERVED_AT,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: annotatedBrowser(),
  };
}

/** Deterministic identities: the same inputs always produce the same aggregate. */
function sequentialId(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `123e4567-e89b-42d3-a456-${String(next).padStart(12, "0")}`;
  };
}

/** Sin aviso en dos cargas: la cookie previa es un hallazgo (dictamen 45). */
const NO_NOTICE = {
  version: 1 as const, visible: "no" as const, appearedAfterMs: null, observedMs: 5000, visibleWithoutScrolling: null,
  options: [], trackingOrder: "tracking_without_notice" as const, loadsAgree: true,
};

export function buildPublicAuditBrowserAggregateFixtureV2() {
  return assemblePublicAuditBaselineAggregateV2({
    capture: baselineCapture(),
    reportId: IDS.reportId,
    startedAt: START,
    completedAt: END,
    createId: sequentialId(),
    consentNotice: NO_NOTICE,
  });
}

describe("public audit browser aggregate fixture (V2)", () => {
  it("matches the committed shared fixture consumed by core, web and API tests", () => {
    const aggregate = buildPublicAuditBrowserAggregateFixtureV2();
    const serialized = `${JSON.stringify(aggregate, null, 2)}\n`;
    if (process.env.DS_REGENERATE_PUBLIC_AUDIT_FIXTURES === "1") writeFileSync(FIXTURE_URL, serialized);
    expect(serialized).toBe(readFileSync(FIXTURE_URL, "utf8"));
  });

  it("carries browser rows and the legal finding in the published report without catalog versions", () => {
    const aggregate = buildPublicAuditBrowserAggregateFixtureV2();
    expect(aggregate.report.findings.map((finding) => finding.findingCode)).toContain("tracking_storage_before_choice");
    expect(aggregate.report.summaryCode).toBe("confirmed_legal_violation");
    expect(JSON.stringify(aggregate.report)).not.toContain("synthetic-catalog-v1");
    expect(JSON.stringify(aggregate.run)).toContain("synthetic-catalog-v1");
    expect(JSON.stringify(aggregate.report)).not.toContain("consent-state");
  });
});
