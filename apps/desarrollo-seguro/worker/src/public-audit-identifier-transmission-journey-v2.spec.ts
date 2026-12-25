import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditCaptureDeterministicFactsV2,
  parsePublicAuditPublishedReportV2,
  parsePublicAuditRunV2,
  type PublicAuditPublishedReportV2,
} from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditV2CookielessIdentifier } from "./public-audit-v2-browser-observation-types.js";
import { annotateAfterRejectWithRecognition, type PublicAuditAppliedAfterRejectV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

/**
 * Recorrido de la medición sin cookies (C3b-1): observación → anotación → bundle → agregado → informe publicado validado.
 * Sin el campo `cookielessIdentifier` el informe no cambia. Con él, aparecen filas categóricas antes de elegir. Si la medición es
 * `measured`, cada proveedor con prueba «almacenado» o «ambas» produce un hallazgo acreditado (C3b-2 y acreditado) y uno con
 * prueba «repetido» produce un candidato no acreditado.
 */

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

const CATALOG: PublicAuditTrackerCatalogV2 = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-ads", provider: "Synthetic Ads", category: "advertising",
    hostnames: [THIRD_PARTY], cookieNames: ["_sad"], firstPartyNames: ["_sad"],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

/** Synthetic identifier value: it never enters the observation, so it must never reach the published report. */
const SYNTHETIC_VALUE = "SYNTHETIC-VALUE-98765432";

function observation(cookielessIdentifier?: PublicAuditV2CookielessIdentifier) {
  return {
    observedAt: OBSERVED_AT, pageLoad: "complete" as const,
    cookies: [{ name: "session", domain: SITE, secure: true, httpOnly: true, sameSite: "lax" as const, session: true, setBy: "unknown" as const }],
    webStorage: [{ storageKind: "local_storage" as const, keyName: "consent-state", hostname: SITE }],
    thirdPartyRequests: [{ hostname: THIRD_PARTY, resourceType: "script" as const, statusCode: 200, outcome: "completed" as const, hasIdentifierParam: true }],
    ...(cookielessIdentifier === undefined ? {} : { cookielessIdentifier }),
  };
}

function capture(
  cookielessIdentifier?: PublicAuditV2CookielessIdentifier,
  afterRejectCookieless?: PublicAuditV2CookielessIdentifier,
): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: OBSERVED_AT,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: annotateBrowserObservationWithRecognition(observation(cookielessIdentifier), SITE, CATALOG),
    ...(afterRejectCookieless === undefined ? {} : { browserAfterReject: afterRejectBrowserFacts(afterRejectCookieless) }),
  };
}

/** Lectura posterior al rechazo aplicada, anotada igual que el procesador (`annotateAfterRejectWithRecognition`). */
function afterRejectBrowserFacts(cookielessIdentifier: PublicAuditV2CookielessIdentifier) {
  const applied: PublicAuditAppliedAfterRejectV2 = {
    status: "applied", observedAt: "2026-12-16T10:00:07.000Z", cookies: [], webStorage: [], thirdPartyRequests: [],
    pageLoad: "complete", pendingRequestCount: 0, cookielessIdentifier,
  };
  return { ...annotateAfterRejectWithRecognition(applied, SITE, CATALOG), observedAt: applied.observedAt };
}

function sequentialId(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `123e4567-e89b-42d3-a456-${String(next).padStart(12, "0")}`;
  };
}

const CAUSAL = createPublicAuditCausalValidationV1();

function publish(cookielessIdentifier?: PublicAuditV2CookielessIdentifier, afterRejectCookieless?: PublicAuditV2CookielessIdentifier) {
  const result = assemblePublicAuditBaselineAggregateV2({
    capture: capture(cookielessIdentifier, afterRejectCookieless), reportId: IDS.reportId, startedAt: START, completedAt: END, createId: sequentialId(),
  });
  const run = parsePublicAuditRunV2(result.run, { facts: parsePublicAuditCaptureDeterministicFactsV2(result.captureFacts) });
  const report: PublicAuditPublishedReportV2 = parsePublicAuditPublishedReportV2(result.report, {
    run, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
  });
  return { result, report };
}

function identifierRows(report: PublicAuditPublishedReportV2) {
  return report.evidence.filter((row) => row.type === "identifier_measurement" || row.type === "identifier_transmission");
}

describe("V2 recorrido de la medición sin cookies en el informe (C3b-1 y C3b-2)", () => {
  it("leaves the report unchanged when the measurement is absent", () => {
    const { result, report } = publish();
    expect(identifierRows(report)).toEqual([]);
    expect(Object.hasOwn(result.captureFacts.branches[0].phases[0]!, "identifierTransmission")).toBe(false);
    expect(report.findings).toEqual(publish().report.findings);
  });

  it("publishes a measured state with its provider and proof, and one accredited finding for a stored-and-repeated provider", () => {
    const { report, result } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "both" }] });
    expect(identifierRows(report)).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "measured", phase: "before_consent", observedAt: OBSERVED_AT }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "synthetic-ads", proof: "both", phase: "before_consent" }),
    ]);
    const transmissionRef = identifierRows(report).find((row) => row.type === "identifier_transmission")!.evidenceRef;
    const measurementRef = identifierRows(report).find((row) => row.type === "identifier_measurement")!.evidenceRef;
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toEqual([
      expect.objectContaining({
        classification: "legal", status: "accredited", certainty: "confirmed", phase: "before_consent", severity: "grave",
        evidenceRefs: [transmissionRef, measurementRef], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
      }),
    ]);
    expect(report.findings.filter((finding) => finding.findingCode.startsWith("tracking_identifier_candidate"))).toEqual([]);
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(report.legalConsequences!.map(({ conductCode }) => conductCode)).toContain("tracker_identifier_without_consent");
    expect(report.consentStates).toEqual(publish().report.consentStates);
    expect(result.captureFacts.branches[1].phases[0]!.identifierTransmission).toEqual({
      observedAt: OBSERVED_AT, status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "both" }],
    });
  });

  it("publishes one candidate, and no accredited finding, for a repeated-only provider in a measured state", () => {
    const { report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "repeated" }] });
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_candidate_repeated")).toEqual([
      expect.objectContaining({ classification: "legal", status: "candidate", certainty: "possible", phase: "before_consent", sourceRefs: [], legalBasisRefs: [] }),
    ]);
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toEqual([]);
    expect(report.legalConsequences!.map(({ conductCode }) => conductCode)).not.toContain("tracker_identifier_without_consent");
    expect(report.summaryCode).not.toBe("confirmed_legal_violation");
  });

  it("keeps a single accredited finding for one measured stored provider, and none for a budget state without completed proofs", () => {
    const { report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] });
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toHaveLength(1);
    expect(report.findings.filter((finding) => finding.findingCode.startsWith("tracking_identifier_candidate"))).toEqual([]);
    const budget = publish({ status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(budget.report.findings).toEqual(publish().report.findings);
    expect(budget.report.legalConsequences).toEqual(publish().report.legalConsequences);
  });

  it("accredits the stored provider when stored is completed and repeated is not measured, without publishing repeated", () => {
    const { report } = publish({ status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] });
    expect(identifierRows(report)).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "not_measured_budget", completedProofs: ["stored"] }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "synthetic-ads", proof: "stored" }),
    ]);
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toHaveLength(1);
    expect(report.findings.filter((finding) => finding.findingCode.startsWith("tracking_identifier_candidate"))).toEqual([]);
  });

  it("publishes a measured state without providers as a measurement row only, with no finding", () => {
    const { report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(identifierRows(report)).toEqual([expect.objectContaining({ type: "identifier_measurement", status: "measured" })]);
    expect(report.findings).toEqual(publish().report.findings);
  });

  it("keeps the not measured state distinct from a measured one, with the proofs it allows", () => {
    const { report } = publish({ status: "not_measured_budget", completedProofs: ["stored"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] });
    expect(identifierRows(report)).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "not_measured_budget" }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "synthetic-ads", proof: "stored" }),
    ]);
    const failed = publish({ status: "not_measured_failed", completedProofs: [], providers: [] });
    expect(identifierRows(failed.report)).toEqual([expect.objectContaining({ type: "identifier_measurement", status: "not_measured_failed" })]);
  });

  it("keeps the serialized report free of values and fingerprints", () => {
    const { result, report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] });
    const serialized = JSON.stringify({ report, captureFacts: result.captureFacts });
    expect(serialized).not.toContain(SYNTHETIC_VALUE);
    expect(serialized).not.toMatch(/fingerprint|salt|hmac/iu);
    for (const row of identifierRows(report)) {
      expect(Object.keys(row).sort()).toEqual(
        row.type === "identifier_measurement"
          ? ["completedProofs", "evidenceRef", "observedAt", "phase", "status", "type"]
          : ["evidenceRef", "observedAt", "phase", "proof", "providerId", "type"],
      );
    }
  });
});

describe("V2 recorrido de la medición sin cookies tras rechazar (variante posterior al rechazo)", () => {
  // Tras rechazar solo existe la prueba «almacenado»: la medición no puede declarar «repetido» en esa fase.
  const AFTER_STORED: PublicAuditV2CookielessIdentifier = { status: "measured", completedProofs: ["stored"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] };

  it("publishes the rejected-phase rows at after_action and one accredited finding for a stored provider after rejecting", () => {
    const { report, result } = publish(undefined, AFTER_STORED);
    const rejectedRows = identifierRows(report).filter((row) => row.phase === "rejected");
    expect(rejectedRows).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "measured", phase: "rejected" }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "synthetic-ads", proof: "stored", phase: "rejected" }),
    ]);
    const measurementRef = rejectedRows[0]!.evidenceRef;
    const transmissionRef = rejectedRows[1]!.evidenceRef;
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_after_reject")).toEqual([
      expect.objectContaining({
        classification: "legal", status: "accredited", certainty: "confirmed", phase: "rejected", severity: "grave",
        evidenceRefs: [transmissionRef, measurementRef], sourceRefs: ["es-lssi"], legalBasisRefs: ["es-lssi"],
      }),
    ]);
    expect(report.legalConsequences!.map(({ conductCode }) => conductCode)).toContain("tracker_identifier_after_reject");
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toEqual([]);
    expect(report.summaryCode).toBe("confirmed_legal_violation");
    expect(result.captureFacts.branches[0]!.phases[1]!.identifierTransmission).toEqual({
      observedAt: "2026-12-16T10:00:07.000Z", status: "measured", completedProofs: ["stored"], providers: [{ providerId: "synthetic-ads", proof: "stored" }],
    });
  });

  it("keeps the before-choice and after-reject measurements apart, each with its own accredited finding and its own phase", () => {
    const { report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] }, AFTER_STORED);
    const before = report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice");
    const after = report.findings.filter((finding) => finding.findingCode === "tracking_identifier_after_reject");
    expect(before).toEqual([expect.objectContaining({ phase: "before_consent", status: "accredited" })]);
    expect(after).toEqual([expect.objectContaining({ phase: "rejected", status: "accredited" })]);
    expect(before[0]!.evidenceRefs.some((ref) => after[0]!.evidenceRefs.includes(ref))).toBe(false);
  });

  it("publishes a not measured state after rejecting as a row only, with no finding", () => {
    const { report } = publish(undefined, { status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(identifierRows(report).filter((row) => row.phase === "rejected")).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "not_measured_budget", phase: "rejected" }),
    ]);
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_after_reject")).toEqual([]);
  });

  it("keeps the before-choice finding when the after-reject proof overflows its own budget, and publishes that state as a row only", () => {
    const { report } = publish({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] }, { status: "not_measured_budget", completedProofs: [], providers: [] });
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_before_choice")).toEqual([
      expect.objectContaining({ phase: "before_consent", status: "accredited" }),
    ]);
    expect(report.findings.filter((finding) => finding.findingCode === "tracking_identifier_after_reject")).toEqual([]);
    expect(identifierRows(report).filter((row) => row.phase === "rejected")).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "not_measured_budget", phase: "rejected" }),
    ]);
  });

  it("leaves the report unchanged when the after-reject measurement is absent", () => {
    const withoutMeasurement = publish();
    expect(identifierRows(withoutMeasurement.report).filter((row) => row.phase === "rejected")).toEqual([]);
    expect(withoutMeasurement.report.findings.filter((finding) => finding.findingCode === "tracking_identifier_after_reject")).toEqual([]);
  });

  it("keeps the serialized report free of the synthetic value", () => {
    const { result, report } = publish(undefined, AFTER_STORED);
    expect(JSON.stringify({ report, captureFacts: result.captureFacts })).not.toContain(SYNTHETIC_VALUE);
  });
});

