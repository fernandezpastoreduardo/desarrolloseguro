import { readFileSync } from "node:fs";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditRunV2,
} from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Recorrido V2 con lectura posterior al rechazo: observación → anotación → bundle → agregado → informe publicado validado.
 * Sin `afterReject` el agregado debe ser idéntico al fixture compartido (regresión).
 */

const FIXTURE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate.json", import.meta.url);
const START = "2026-12-16T10:00:00.000Z";
const END = "2026-12-16T10:00:10.000Z";
const BASELINE_AT = "2026-12-16T10:00:05.000Z";
const AFTER_CLICK_AT = "2026-12-16T10:00:08.000Z";
const SITE = "example.org";
const THIRD_PARTY = "ads.example.net";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  reportId: "123e4567-e89b-42d3-a456-426614174033",
};

// Same synthetic catalog and inputs as the shared fixture (public-audit-browser-aggregate-fixture-v2.spec.ts).
const CATALOG: PublicAuditTrackerCatalogV2 = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads", provider: "Synthetic Ads", category: "advertising",
    hostnames: [THIRD_PARTY], cookieNames: ["_sad"], firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs", reviewedAt: "2026-12-16",
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

const CAUSAL = createPublicAuditCausalValidationV1();

function baselineBrowser() {
  return annotateBrowserObservationWithRecognition({
    observedAt: BASELINE_AT, pageLoad: "complete",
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

function capture(afterReject: boolean): PublicAuditBaselineCaptureInputV2 {
  const base: PublicAuditBaselineCaptureInputV2 = {
    ...IDS, requestedHostname: SITE, observedAt: BASELINE_AT,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: baselineBrowser(),
  };
  if (!afterReject) return base;
  // Post-click reading: a tracker cookie that only appears after rejecting, plus one delta third-party request.
  const applied = {
    status: "applied" as const, observedAt: AFTER_CLICK_AT,
    cookies: [{ name: "_sad", domain: THIRD_PARTY, secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const }],
    webStorage: [],
    thirdPartyRequests: [{ hostname: THIRD_PARTY, resourceType: "image", statusCode: 200, outcome: "completed" as const, hasIdentifierParam: false }],
    pageLoad: "complete" as const, pendingRequestCount: 0,
  };
  return {
    ...base,
    browserAfterReject: { ...annotateAfterRejectWithRecognition(applied, SITE, CATALOG), observedAt: AFTER_CLICK_AT },
  };
}

/** Deterministic identities, as in the shared fixture. */
function sequentialId(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `123e4567-e89b-42d3-a456-${String(next).padStart(12, "0")}`;
  };
}

function aggregate(afterReject: boolean) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(afterReject), reportId: IDS.reportId, startedAt: START, completedAt: END, createId: sequentialId(),
  });
}

function parsePublished(result: ReturnType<typeof aggregate>) {
  const run = parsePublicAuditRunV2(result.run, { facts: parsePublicAuditCaptureDeterministicFactsV2(result.captureFacts) });
  return parsePublicAuditPublishedReportV2(result.report, {
    run, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
  });
}

describe("V2 recorrido con la lectura posterior al rechazo (paso 2b-ii)", () => {
  it("publishes the rejected phase: the report validates and the rejected facts are visible", () => {
    const result = aggregate(true);
    const report = parsePublished(result);

    expect(report.consentStates.rejected).toBe("observed");
    expect(report.consentStates.before_consent).toBe("observed");
    const rejectedCookies = report.evidence.filter((row) => row.type === "cookie" && row.phase === "rejected");
    expect(rejectedCookies).toEqual([expect.objectContaining({ name: "_sad", hostname: THIRD_PARTY, firstParty: false })]);
    expect(report.evidence.filter((row) => row.type === "third_party_request" && row.phase === "rejected")).toHaveLength(1);
    // Both consent branches publish the single baseline (2 cookies each); the post-click rows keep their own phase.
    expect(report.evidence.filter((row) => row.type === "cookie" && row.phase === "before_consent")).toHaveLength(4);
    expect(JSON.stringify(report)).not.toContain("synthetic-catalog-v1");
    expect(JSON.stringify(report)).not.toContain("consent-state");
  });

  it("keeps the report incomplete and the consent stage incomplete: accept and withdraw are still missing", () => {
    const report = parsePublished(aggregate(true));
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.status).toBe("incomplete");
    expect(report.consentStates.accepted).toBe("unavailable");
    expect(report.consentStates.withdrawn).toBe("unavailable");
  });

  it("accredits the persisting tracker cookie as a legal finding of the rejected phase, validated by the report", () => {
    const report = parsePublished(aggregate(true));
    const afterRejectLegal = report.findings.filter((finding) => finding.classification === "legal" && finding.phase === "rejected");
    expect(afterRejectLegal).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_persists_after_reject", status: "accredited", severity: "grave", certainty: "confirmed",
    })]);
    expect(report.legalConsequences.map(({ conductCode }) => conductCode)).toEqual(
      expect.arrayContaining(["tracker_storage_without_consent", "tracker_storage_after_reject"]));
  });

  it("without the post-click reading the aggregate is byte-identical to the shared fixture", () => {
    const serialized = `${JSON.stringify(aggregate(false), null, 2)}\n`;
    expect(serialized).toBe(readFileSync(FIXTURE_URL, "utf8"));
    expect(parsePublished(aggregate(false)).consentStates.rejected).toBe("unavailable");
  });
});
