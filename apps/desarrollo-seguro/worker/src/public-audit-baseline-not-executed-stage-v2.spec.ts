import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

// CUB2 · A3: `accept_withdraw` no se ejecuta en esta versión. Esa sola causa no deja la etapa de captura incompleta,
// no añade diagnósticos stage_failed ni coverage_gap y se declara como limitación propia del informe. Si la captura
// está incompleta por otra causa (p. ej. falta la lectura tras el rechazo), la etapa sigue incompleta.

const T = "2026-12-15T10:00:05.000Z";
const SITE = "example.org";
const NOT_EXECUTED_LIMITATION = { code: "accept_withdraw_not_executed_in_version", scope: "run" };
const IDS = {
  analysisId: "123e4567-e89b-42d3-a456-426614174090",
  runId: "123e4567-e89b-42d3-a456-426614174091",
  requestId: "123e4567-e89b-42d3-a456-426614174092",
};
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [],
  seed: createPrivacyTrackerSeed(new Set()),
  catalogVersion: "synthetic-catalog-v1",
});

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    ...IDS, requestedHostname: SITE, observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
    browser: annotateBrowserObservationWithRecognition({
      observedAt: T, pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [],
    }, SITE, CATALOG),
    browserAfterReject: {
      ...annotateBrowserObservationWithRecognition({
        observedAt: T, pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [],
      }, SITE, CATALOG),
      observedAt: T,
    },
    ...overrides,
  };
}

function aggregate(input: PublicAuditBaselineCaptureInputV2) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: input, reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID,
  });
}

describe("assemblePublicAuditBaselineAggregateV2: accept_withdraw no ejecutada (CUB2 A3)", () => {
  it("con el rechazo observado, la etapa de captura queda completa y no hay stage_failed ni coverage_gap de captura", () => {
    const { run, report, captureFacts } = aggregate(capture());

    expect(run.stages.find(({ stage }) => stage === "capture")).toEqual({ stage: "capture", state: "complete" });
    expect(captureFacts.captureComplete).toBe(false);
    expect(report.diagnostics.diagnostics.filter(({ stage }) => stage === "capture")).toEqual([]);
    expect(report.coverage.unobserved.filter(({ stage }) => stage === "capture")).toEqual([]);
  });

  it("la limitación propia de la rama no ejecutada aparece en el informe y no cambia la observación esencial", () => {
    const { report } = aggregate(capture());

    expect(report.diagnostics.limitations).toEqual([expect.objectContaining(NOT_EXECUTED_LIMITATION)]);
    expect(report.limitations).toEqual(["accept_withdraw_not_executed_in_version"]);
    expect(report.status).toBe("incomplete");
    expect(report.score).toMatchObject({ state: "not_evaluable", value: null });
  });

  it("si la captura está incompleta por otra causa (sin lectura tras el rechazo), la etapa sigue incompleta", () => {
    const { run, report } = aggregate(capture({ browserAfterReject: undefined }));

    expect(run.stages.find(({ stage }) => stage === "capture")).toMatchObject({
      stage: "capture", state: "incomplete", causeCode: "capture_observation_incomplete",
    });
    expect(report.diagnostics.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ stage: "capture", code: "assessment_incomplete", effect: "stage_failed" }),
    ]));
    expect(report.diagnostics.limitations).toEqual([expect.objectContaining(NOT_EXECUTED_LIMITATION)]);
  });

  it("si el navegador declaró una causa de captura, la etapa sigue incompleta con esa causa aunque el rechazo esté observado", () => {
    const { run } = assemblePublicAuditBaselineAggregateV2({
      capture: capture(), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
      completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, captureCauseCode: "capture_budget_exceeded",
    });
    expect(run.stages.find(({ stage }) => stage === "capture")).toMatchObject({
      stage: "capture", state: "incomplete", causeCode: "capture_budget_exceeded",
    });
  });
});
