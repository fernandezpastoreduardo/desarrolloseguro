import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditV2RejectAmbiguityDetail } from "./public-audit-v2-consent-reject-ambiguity.js";
import { rejectAmbiguityReportLimitationOf } from "./public-audit-v2-reject-ambiguity-limitation.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

// CUB2 C (productor): con la bandera del localizador encendida, dos controles candidatos a rechazar en el mismo gestor
// se declaran en el informe como limitación de consentimiento no concluyente. Con la bandera apagada o en cualquier
// otro caso el informe no cambia.

const T = "2026-12-15T10:00:05.000Z";
const SITE = "example.org";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174110",
  runId: "123e4567-e89b-42d3-a456-426614174111",
  requestId: "123e4567-e89b-42d3-a456-426614174112",
};
const CATALOG = createPublicAuditTrackerCatalogV2({ curated: [], seed: createPrivacyTrackerSeed(new Set()), catalogVersion: "synthetic-catalog-v1" });
const AMBIGUOUS: PublicAuditV2RejectAmbiguityDetail = {
  candidateCount: 2, mechanismCount: 1, perMechanismCounts: [2], roleCounts: { button: 2, link: 0 },
  positions: ["top_left", "top_right"], hiddenCount: 0, tieReason: "multiple_candidates_same_mechanism",
};

function capture(): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: annotateBrowserObservationWithRecognition({ observedAt: T, pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [] }, SITE, CATALOG),
  };
}

function aggregate(rejectAmbiguityLimitation?: boolean) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
    ...(rejectAmbiguityLimitation === undefined ? {} : { rejectAmbiguityLimitation }),
  });
}

describe("regla de la limitación de ambigüedad (CUB2 C)", () => {
  it("solo dos candidatos en el mismo gestor producen la limitación", () => {
    expect(rejectAmbiguityReportLimitationOf(AMBIGUOUS)).toBe(true);
    expect(rejectAmbiguityReportLimitationOf({ ...AMBIGUOUS, candidateCount: 3, perMechanismCounts: [3] })).toBe(false);
    expect(rejectAmbiguityReportLimitationOf({
      ...AMBIGUOUS, candidateCount: 2, mechanismCount: 2, perMechanismCounts: [1, 1], tieReason: "multiple_mechanisms",
    })).toBe(false);
    expect(rejectAmbiguityReportLimitationOf(null)).toBe(false);
    expect(rejectAmbiguityReportLimitationOf(undefined)).toBe(false);
  });
});

describe("assemblePublicAuditBaselineAggregateV2: limitación de ambigüedad del rechazo (CUB2 C)", () => {
  it("con la limitación pedida, el informe la declara sobre el control de consentimiento y la validación pasa", () => {
    const { report } = aggregate(true);

    expect(report.limitations).toEqual(["accept_withdraw_not_executed_in_version", "consent_reject_control_ambiguous"]);
    expect(report.diagnostics.limitations).toEqual(expect.arrayContaining([
      { code: "consent_reject_control_ambiguous", scope: "control", controlId: "DS-CONSENT-01" },
    ]));
    expect(report.status).toBe("incomplete");
  });

  it("sin la limitación pedida, el informe no cambia respecto a la declaración de A3", () => {
    const { report } = aggregate(false);

    expect(report.limitations).toEqual(["accept_withdraw_not_executed_in_version"]);
    expect(report.diagnostics.limitations).toEqual([{ code: "accept_withdraw_not_executed_in_version", scope: "run" }]);
  });
});
