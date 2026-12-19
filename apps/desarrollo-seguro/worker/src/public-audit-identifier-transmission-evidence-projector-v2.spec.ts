import { parsePublicAuditCaptureDeterministicFactsV2, type PublicAuditCaptureDeterministicFactsV2 } from "@desarrolloseguro/core";
import { describe, expect, it } from "vitest";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { projectIdentifierTransmissionEvidenceV2 } from "./public-audit-identifier-transmission-evidence-projector-v2.js";
import type { PublicAuditV2CookielessIdentifier } from "./public-audit-v2-browser-observation-types.js";
import {
  annotateAfterRejectWithRecognition,
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

const OBSERVED_AT = "2026-12-16T10:00:05.000Z";
const AFTER_REJECT_AT = "2026-12-16T10:00:07.000Z";
const SITE = "example.org";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174030",
  runId: "123e4567-e89b-42d3-a456-426614174031",
  requestId: "123e4567-e89b-42d3-a456-426614174032",
  reportId: "123e4567-e89b-42d3-a456-426614174033",
};
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [],
  seed: createPrivacyTrackerSeed(new Set()),
  catalogVersion: "synthetic-catalog-v1",
});

function observation(cookielessIdentifier?: PublicAuditV2CookielessIdentifier) {
  return {
    observedAt: OBSERVED_AT, pageLoad: "complete" as const, cookies: [], webStorage: [], thirdPartyRequests: [],
    ...(cookielessIdentifier === undefined ? {} : { cookielessIdentifier }),
  };
}

function facts(
  cookielessIdentifier?: PublicAuditV2CookielessIdentifier,
  afterRejectCookieless?: PublicAuditV2CookielessIdentifier,
): PublicAuditCaptureDeterministicFactsV2 {
  const input: PublicAuditBaselineCaptureInputV2 = {
    ...IDS, requestedHostname: SITE, observedAt: OBSERVED_AT,
    dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: annotateBrowserObservationWithRecognition(observation(cookielessIdentifier), SITE, CATALOG),
    ...(afterRejectCookieless === undefined ? {} : {
      browserAfterReject: {
        ...annotateAfterRejectWithRecognition({
          status: "applied", observedAt: AFTER_REJECT_AT, cookies: [], webStorage: [], thirdPartyRequests: [],
          pageLoad: "complete", pendingRequestCount: 0, cookielessIdentifier: afterRejectCookieless,
        }, SITE, CATALOG),
        observedAt: AFTER_REJECT_AT,
      },
    }),
  };
  let next = 0;
  const createId = () => `123e4567-e89b-42d3-a456-${String(++next).padStart(12, "0")}`;
  const result = assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: IDS.reportId, startedAt: "2026-12-16T10:00:00.000Z", completedAt: "2026-12-16T10:00:10.000Z", createId,
  });
  return parsePublicAuditCaptureDeterministicFactsV2(result.captureFacts);
}

describe("medición sin cookies: anotación y proyección de filas (C3b-1)", () => {
  it("annotates no measurement when the observation does not carry the field", () => {
    expect(Object.hasOwn(annotateBrowserObservationWithRecognition(observation(), SITE, CATALOG), "identifierTransmission")).toBe(false);
  });

  it("annotates the categorical measurement only, and refuses the reserved disabled state", () => {
    const annotated = annotateBrowserObservationWithRecognition(observation({
      status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }],
    }), SITE, CATALOG);
    expect(annotated.identifierTransmission).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "synthetic-ads", proof: "stored" }] });
    expect(() => annotateBrowserObservationWithRecognition(observation({ status: "not_measured_disabled", completedProofs: [], providers: [] }), SITE, CATALOG))
      .toThrow();
  });

  it("projects no rows when the facts carry no measurement", () => {
    expect(projectIdentifierTransmissionEvidenceV2(facts())).toEqual([]);
  });

  it("projects one measurement row and one row per provider, once, from the reject branch", () => {
    const rows = projectIdentifierTransmissionEvidenceV2(facts({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "alpha-ads", proof: "both" }, { providerId: "beta-metrics", proof: "repeated" }],
    }));
    expect(rows).toEqual([
      expect.objectContaining({ type: "identifier_measurement", status: "measured", phase: "before_consent", observedAt: OBSERVED_AT }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "alpha-ads", proof: "both" }),
      expect.objectContaining({ type: "identifier_transmission", providerId: "beta-metrics", proof: "repeated" }),
    ]);
    const refs = rows.map((row) => row.evidenceRef);
    expect(new Set(refs).size).toBe(refs.length);
    expect(refs.every((ref) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(ref))).toBe(true);
  });

  it("projects the not measured states with their own status and no rows for a measured-without-providers case", () => {
    expect(projectIdentifierTransmissionEvidenceV2(facts({ status: "not_measured_budget", completedProofs: [], providers: [] })))
      .toEqual([expect.objectContaining({ type: "identifier_measurement", status: "not_measured_budget" })]);
    expect(projectIdentifierTransmissionEvidenceV2(facts({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] })))
      .toEqual([expect.objectContaining({ type: "identifier_measurement", status: "measured" })]);
  });
});

describe("medición sin cookies tras rechazar: proyección de filas de la fase rejected", () => {
  it("projects the rejected-phase rows at after_action, apart from the before_consent rows", () => {
    const rows = projectIdentifierTransmissionEvidenceV2(facts(
      { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "alpha-ads", proof: "repeated" }] },
      { status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "alpha-ads", proof: "stored" }] },
    ));
    expect(rows).toEqual([
      expect.objectContaining({ type: "identifier_measurement", phase: "before_consent", observedAt: OBSERVED_AT }),
      expect.objectContaining({ type: "identifier_transmission", phase: "before_consent", providerId: "alpha-ads", proof: "repeated" }),
      expect.objectContaining({ type: "identifier_measurement", phase: "rejected", observedAt: AFTER_REJECT_AT, status: "measured" }),
      expect.objectContaining({ type: "identifier_transmission", phase: "rejected", providerId: "alpha-ads", proof: "stored", observedAt: AFTER_REJECT_AT }),
    ]);
    const refs = rows.map((row) => row.evidenceRef);
    expect(new Set(refs).size).toBe(refs.length);
  });

  it("projects nothing for the rejected phase when the after-reject measurement is absent", () => {
    expect(projectIdentifierTransmissionEvidenceV2(facts(undefined, undefined))).toEqual([]);
    expect(projectIdentifierTransmissionEvidenceV2(facts(undefined, { status: "not_measured_failed", completedProofs: [], providers: [] })))
      .toEqual([expect.objectContaining({ type: "identifier_measurement", phase: "rejected", status: "not_measured_failed" })]);
  });
});

