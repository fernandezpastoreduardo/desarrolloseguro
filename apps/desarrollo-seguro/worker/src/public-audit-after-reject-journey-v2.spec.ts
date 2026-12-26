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

const FIXTURE_URL = new URL("../../test-fixtures/public-audit-v2-browser-aggregate-single-score.json", import.meta.url);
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
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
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

/** Baseline without the tracker cookie: isolates the request-only scenario from any cookie finding. */
function baselineBrowserWithoutTrackerCookie() {
  return annotateBrowserObservationWithRecognition({
    observedAt: BASELINE_AT, pageLoad: "complete",
    cookies: [{ name: "session", domain: SITE, secure: true, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" }],
    webStorage: [{ storageKind: "local_storage", keyName: "consent-state", hostname: SITE }],
    thirdPartyRequests: [],
  }, SITE, CATALOG);
}

type AfterRejectScenario = "none" | "cookie_and_request" | "request_only" | "identifier_request_only" | "request_blocked_only";

function capture(scenario: AfterRejectScenario, baseline = baselineBrowser()): PublicAuditBaselineCaptureInputV2 {
  const base: PublicAuditBaselineCaptureInputV2 = {
    ...IDS, requestedHostname: SITE, observedAt: BASELINE_AT,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: baseline,
  };
  if (scenario === "none") return base;
  // Post-click reading (delta): a tracker cookie that only appears after rejecting, and/or one third-party request.
  const cookies = scenario === "cookie_and_request"
    ? [{ name: "_sad", domain: THIRD_PARTY, secure: true, httpOnly: false, sameSite: "none" as const, session: false, setBy: "unknown" as const }]
    : [];
  const applied = {
    status: "applied" as const, observedAt: AFTER_CLICK_AT,
    cookies,
    webStorage: [],
    thirdPartyRequests: [scenario === "request_blocked_only"
      // A request the auditor blocked: never effected, so it is an attempt and carries no transmitted identifier.
      ? { hostname: THIRD_PARTY, resourceType: "image", statusCode: null, outcome: "blocked" as const, hasIdentifierParam: true }
      : {
        hostname: THIRD_PARTY, resourceType: "image", statusCode: 200, outcome: "completed" as const,
        hasIdentifierParam: scenario === "identifier_request_only",
      }],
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

/** Sin aviso en dos cargas, como en el fixture compartido. */
const NO_NOTICE = {
  version: 1 as const, visible: "no" as const, appearedAfterMs: null, observedMs: 5000, visibleWithoutScrolling: null,
  options: [], trackingOrder: "tracking_without_notice" as const, loadsAgree: true,
};

function aggregate(scenario: AfterRejectScenario, baseline = baselineBrowser()) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(scenario, baseline), reportId: IDS.reportId, startedAt: START, completedAt: END, createId: sequentialId(),
    consentNotice: NO_NOTICE,
  });
}

function parsePublished(result: ReturnType<typeof aggregate>) {
  const run = parsePublicAuditRunV2(result.run, { facts: parsePublicAuditCaptureDeterministicFactsV2(result.captureFacts) });
  return parsePublicAuditPublishedReportV2(result.report, {
    run, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
  });
}

/** Lo que resta y topa. Observar el rechazo puede añadir controles evaluados, pero un candidato no resta ni topa. */
function figureOf(score: unknown) {
  const { controls, appliedCap } = score as { controls: { controlId: string; status: string; deduction: number }[]; appliedCap: unknown };
  return { failed: controls.filter(({ status }) => status === "failed"), appliedCap };
}

describe("V2 recorrido con la lectura posterior al rechazo (paso 2b-ii)", () => {
  it("publishes the rejected phase: the report validates and the rejected facts are visible", () => {
    const result = aggregate("cookie_and_request");
    const report = parsePublished(result);

    expect(report.consentStates.rejected).toBe("observed");
    expect(report.consentStates.before_consent).toBe("observed");
    const rejectedCookies = report.evidence.filter((row) => row.type === "cookie" && row.phase === "rejected");
    expect(rejectedCookies).toEqual([expect.objectContaining({ name: "_sad", hostname: THIRD_PARTY, firstParty: false })]);
    expect(report.evidence.filter((row) => row.type === "third_party_request" && row.phase === "rejected")).toHaveLength(1);
    // The single baseline is published once (2 cookies, reject branch); the post-click rows keep their own phase.
    expect(report.evidence.filter((row) => row.type === "cookie" && row.phase === "before_consent")).toHaveLength(2);
    expect(JSON.stringify(report)).not.toContain("synthetic-catalog-v1");
    expect(JSON.stringify(report)).not.toContain("consent-state");
  });

  it("keeps the report incomplete and the consent stage incomplete: accept and withdraw are still missing", () => {
    const report = parsePublished(aggregate("cookie_and_request"));
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.status).toBe("incomplete");
    expect(report.consentStates.accepted).toBe("unavailable");
    expect(report.consentStates.withdrawn).toBe("unavailable");
  });

  it("accredits the persisting tracker cookie as a legal finding of the rejected phase, validated by the report", () => {
    const report = parsePublished(aggregate("cookie_and_request"));
    const afterRejectLegal = report.findings.filter((finding) =>
      finding.classification === "legal" && finding.phase === "rejected" && finding.status === "accredited");
    expect(afterRejectLegal).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_persists_after_reject", status: "accredited", severity: "grave", certainty: "confirmed",
    })]);
    expect(report.legalConsequences!.map(({ conductCode }) => conductCode)).toEqual(
      expect.arrayContaining(["tracker_storage_without_consent", "tracker_storage_after_reject"]));
  });

  it("publishes the request after reject as a pending candidate that does not change the score or the legal sections", () => {
    const report = parsePublished(aggregate("cookie_and_request"));
    const candidates = report.findings.filter((finding) => finding.status === "candidate");
    expect(candidates).toEqual([expect.objectContaining({
      findingCode: "tracking_request_after_reject", classification: "legal", phase: "rejected",
      status: "candidate", certainty: "possible", sourceRefs: [], legalBasisRefs: [],
    })]);
    expect(report.legalConsequences!.some(({ findingId }) => candidates.some((candidate) => candidate.findingId === findingId))).toBe(false);
  });

  it("a request after reject alone validates, keeps the summary and the score of the same run without it", () => {
    const withoutTrackerCookie = baselineBrowserWithoutTrackerCookie();
    const requestOnly = parsePublished(aggregate("request_only", withoutTrackerCookie));
    const baselineOnly = parsePublished(aggregate("none", withoutTrackerCookie));

    expect(requestOnly.summaryCode).toBe(baselineOnly.summaryCode);
    expect(requestOnly.summaryCode).not.toBe("confirmed_legal_violation");
    expect(requestOnly.findings.filter((finding) => finding.status === "candidate")).toEqual([expect.objectContaining({
      findingCode: "tracking_request_after_reject", status: "candidate", phase: "rejected",
    })]);
    expect(requestOnly.legalConsequences).toEqual([]);
    // The candidate's own fact group is uncredited (severity none, no penalty); the rest of the rubric is unchanged.
    const candidateGroups = requestOnly.rubric.groups.filter(({ factGroupRef }) => factGroupRef.startsWith("tracker-request-after-reject-"));
    expect(candidateGroups).toEqual([expect.objectContaining({ severity: "none", consequencePenalty: 0, distributionPenalty: 0 })]);
    const credited = (rubric: typeof baselineOnly.rubric) => rubric.groups
      .filter(({ factGroupRef }) => !factGroupRef.startsWith("tracker-request-after-reject-"))
      .map(({ severity, consequencePenalty, distributionPenalty }) => ({ severity, consequencePenalty, distributionPenalty }));
    expect(credited(requestOnly.rubric)).toEqual(credited(baselineOnly.rubric));
    expect(figureOf(requestOnly.score)).toEqual(figureOf(baselineOnly.score));
    const accredited = (findings: typeof baselineOnly.findings) => findings.filter((finding) => finding.status === "accredited")
      .map(({ findingCode, severity, phase }) => ({ findingCode, severity, phase }));
    expect(accredited(requestOnly.findings)).toEqual(accredited(baselineOnly.findings));
  });

  it("a request blocked by the auditor after reject is published as an attempt candidate, not as a transmission, and validates", () => {
    const withoutTrackerCookie = baselineBrowserWithoutTrackerCookie();
    const blockedOnly = parsePublished(aggregate("request_blocked_only", withoutTrackerCookie));
    const baselineOnly = parsePublished(aggregate("none", withoutTrackerCookie));

    const candidates = blockedOnly.findings.filter((finding) => finding.status === "candidate");
    expect(candidates).toEqual([expect.objectContaining({
      findingCode: "tracking_request_attempt_after_reject", classification: "legal", phase: "rejected",
      certainty: "possible", sourceRefs: [], legalBasisRefs: [],
    }), expect.objectContaining({ findingCode: "tracking_identifier_request_after_reject", certainty: "possible" })]);
    expect(blockedOnly.evidence.filter((row) => row.type === "third_party_request" && row.phase === "rejected")).toEqual([
      expect.objectContaining({ outcome: "blocked", statusCode: null }),
    ]);
    expect(blockedOnly.legalConsequences).toEqual([]);
    expect(blockedOnly.summaryCode).toBe(baselineOnly.summaryCode);
    expect(figureOf(blockedOnly.score)).toEqual(figureOf(baselineOnly.score));
  });

  it("without the post-click reading the aggregate is byte-identical to the shared fixture", () => {
    const serialized = `${JSON.stringify(aggregate("none"), null, 2)}\n`;
    expect(serialized).toBe(readFileSync(FIXTURE_URL, "utf8"));
    expect(parsePublished(aggregate("none")).consentStates.rejected).toBe("unavailable");
  });

  it("a request with an identifier parameter after reject validates, adds only candidates, and keeps the summary, score and legal sections of the same run without it", () => {
    const withoutTrackerCookie = baselineBrowserWithoutTrackerCookie();
    const identifierOnly = parsePublished(aggregate("identifier_request_only", withoutTrackerCookie));
    const baselineOnly = parsePublished(aggregate("none", withoutTrackerCookie));

    const identifierRows = identifierOnly.evidence.filter((row) => row.type === "third_party_request" && row.phase === "rejected");
    expect(identifierRows).toEqual([expect.objectContaining({ hasIdentifierParam: true })]);
    const candidates = identifierOnly.findings.filter((finding) => finding.status === "candidate");
    expect(candidates.map(({ findingCode }) => findingCode).sort()).toEqual([
      "tracking_identifier_request_after_reject", "tracking_request_after_reject",
    ]);
    expect(candidates.find(({ findingCode }) => findingCode === "tracking_identifier_request_after_reject")).toEqual(
      expect.objectContaining({ classification: "legal", phase: "rejected", certainty: "possible", sourceRefs: [], legalBasisRefs: [] }));
    expect(identifierOnly.legalConsequences).toEqual([]);

    expect(identifierOnly.summaryCode).toBe(baselineOnly.summaryCode);
    expect(identifierOnly.summaryCode).not.toBe("confirmed_legal_violation");
    const candidateGroups = identifierOnly.rubric.groups.filter(({ factGroupRef }) => factGroupRef.startsWith("tracker-identifier-after-reject-"));
    expect(candidateGroups).toEqual([expect.objectContaining({ severity: "none", consequencePenalty: 0, distributionPenalty: 0 })]);
    const credited = (rubric: typeof baselineOnly.rubric) => rubric.groups
      .filter(({ factGroupRef }) => !factGroupRef.startsWith("tracker-request-after-reject-") &&
        !factGroupRef.startsWith("tracker-identifier-after-reject-"))
      .map(({ severity, consequencePenalty, distributionPenalty }) => ({ severity, consequencePenalty, distributionPenalty }));
    expect(credited(identifierOnly.rubric)).toEqual(credited(baselineOnly.rubric));
    expect(figureOf(identifierOnly.score)).toEqual(figureOf(baselineOnly.score));
    const accredited = (findings: typeof baselineOnly.findings) => findings.filter((finding) => finding.status === "accredited")
      .map(({ findingCode, severity, phase }) => ({ findingCode, severity, phase }));
    expect(accredited(identifierOnly.findings)).toEqual(accredited(baselineOnly.findings));
  });
});
