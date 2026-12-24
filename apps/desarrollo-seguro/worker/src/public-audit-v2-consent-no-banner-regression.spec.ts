import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";

/*
 * Regresión de «Sin banner» (spec «Sin banner», 2026-12-24, lote 2, CAP3; criterio de los dictámenes 10 y 12). Fija el
 * comportamiento actual: no cambia. Sin reglas nuevas. Sin control de rechazo:
 *  - con cookies no exentas (etapa `applicable` o `indeterminate`): la observación esencial queda incompleta y la nota es nula;
 *  - sin cookies no exentas (`not_applicable`): «no aplica», sin paso de rechazo, con nota calculada.
 */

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
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
    browser: { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true },
    // Sin banner: el paso de rechazo no encuentra control (`control_not_found`); no hay lectura posterior al rechazo.
    browserAfterReject: undefined,
    ...overrides,
  } as PublicAuditBaselineCaptureInputV2;
}

function aggregate(consentStage: Parameters<typeof assemblePublicAuditBaselineAggregateV2>[0]["consentStage"]) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: capture(), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, consentStage,
  });
}

describe("sin banner: criterio de los dictámenes 10 y 12 (regresión)", () => {
  it("con cookies no exentas y sin control de rechazo, la observación esencial queda incompleta y la nota es nula", () => {
    const { run, report } = aggregate({ status: "indeterminate", motive: "unrecognized_undeclared" });

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({
      stage: "consent", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expect(report).toMatchObject({
      consentStage: { status: "indeterminate", motive: "unrecognized_undeclared" },
      score: { state: "not_evaluable", reasonCodes: ["essential_observation_incomplete"] },
    });
  });

  it("con cookies no exentas y etapa aplicable sin lectura de rechazo, la nota también es nula", () => {
    const { run, report } = aggregate({ status: "applicable", motive: "unexempt_cookies_normal_flow" });

    expect(run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(report.score).toMatchObject({ state: "not_evaluable", reasonCodes: ["essential_observation_incomplete"] });
  });

  it("sin cookies no exentas («no aplica») no requiere paso de rechazo y la nota se calcula", () => {
    const { run, report } = aggregate({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });

    expect(run).toMatchObject({ status: "complete" });
    expect(run.coverage).toMatchObject({
      essentialObservationStatus: "complete",
      unobserved: [{ controlId: "DS-CAPTURE-01", stage: "capture", causeCode: "capture_observation_incomplete" }],
    });
    expect(run.stages.find(({ stage }) => stage === "consent")).toEqual({ stage: "consent", state: "complete" });
    expect(report.consentStage).toEqual({ status: "not_applicable", motive: "no_unexempt_cookies_two_loads" });
    expect(report.score).toMatchObject({ state: "scored" });
    expect(report.score.value).toEqual(expect.any(Number));
  });
});
