import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import type { PublicAuditPublishedConsentStageV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";

/*
 * Spec «No concluyente: nota V3 provisional con las partes medidas» (2026-12-24, lote 2, CAP4). Fija el criterio nuevo:
 *  - consentimiento no concluyente (caso a: etapa indeterminada con motivo de captura o ambigüedad; caso b: control
 *    localizado sin rechazo observado) → la nota V3 se calcula, es provisional y no se anula;
 *  - «sin banner» (ningún control localizado) → sin cambio: nota V3 nula por observación esencial incompleta.
 * La nota V2 y el contrato de `run` no cambian.
 */

const T = "2026-12-15T10:00:05.000Z";
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174040",
  runId: "123e4567-e89b-42d3-a456-426614174041",
  requestId: "123e4567-e89b-42d3-a456-426614174042",
};

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
    browser: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true },
    browserAfterReject: undefined,
    ...overrides,
  } as PublicAuditBaselineCaptureInputV2;
}

function aggregate(consentStage: PublicAuditPublishedConsentStageV2, overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(overrides), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, consentStage, scoreV3: { enabled: true },
  });
}

describe("consentimiento no concluyente: nota V3 provisional (CAP4)", () => {
  it("control localizado sin rechazo observado: motivo de «no evaluado», nota V3 provisional y no nula", () => {
    const { run, report } = aggregate({ status: "applicable", motive: "consent_control_located" });

    expect(report.consentStage).toEqual({ status: "indeterminate", motive: "reject_observation_not_evaluated" });
    expect(report.scoreV3).toMatchObject({ provisional: true, completeness: "partial", unavailableReason: null });
    expect(report.scoreV3?.score).toEqual(expect.any(Number));
    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(report.score).toMatchObject({ state: "not_evaluable", reasonCodes: ["essential_observation_incomplete"] });
  });

  it("etapa indeterminada por ambigüedad: la nota V3 es provisional y no nula", () => {
    const { report } = aggregate({ status: "indeterminate", motive: "ambiguous_consent_control" });

    expect(report.consentStage).toEqual({ status: "indeterminate", motive: "ambiguous_consent_control" });
    expect(report.scoreV3).toMatchObject({ provisional: true, completeness: "partial" });
    expect(report.scoreV3?.score).toEqual(expect.any(Number));
  });

  it("sin banner (`unrecognized_undeclared`) sigue sin nota V3 por observación esencial incompleta", () => {
    const { report } = aggregate({ status: "indeterminate", motive: "unrecognized_undeclared" });

    expect(report.consentStage).toEqual({ status: "indeterminate", motive: "unrecognized_undeclared" });
    expect(report.scoreV3).toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
  });

  it("etapa aplicable por cookies no exentas sin control localizado sigue sin nota V3", () => {
    const { report } = aggregate({ status: "applicable", motive: "unexempt_cookies_normal_flow" });

    expect(report.consentStage).toEqual({ status: "applicable", motive: "unexempt_cookies_normal_flow" });
    expect(report.scoreV3).toMatchObject({ score: null, unavailableReason: "essential_observation_incomplete" });
  });
});
