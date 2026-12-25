/**
 * Composición real del informe con la nota única («Metodología V3»). Usa el agregado de línea base con
 * observación esencial completa (mismo recorrido que `public-audit-baseline-aggregate-v2.spec.ts`), sin red ni navegador
 * real. Datos sintéticos: ningún dato de sitio real.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  annotateBrowserObservationWithRecognition,
  createPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

const T = "2026-12-15T10:00:05.000Z";
const SITE = "example.org";
const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: ["stats.example.net"], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});
const CLEAN_BROWSER = { cookies: [], webStorage: [], thirdPartyRequests: [], browserLoadComplete: true } as const;

/** Captura sintética completa: transporte observado, cabeceras completas y navegador sin cookies. */
function completeCapture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    analysisId: "123e4567-e89b-42d3-a456-426614174030",
    runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032",
    requestedHostname: SITE, observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 2, aaaaRecordCount: 1, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
    browser: { ...CLEAN_BROWSER },
    browserAfterReject: { ...CLEAN_BROWSER, observedAt: T },
    ...overrides,
  } as PublicAuditBaselineCaptureInputV2;
}

/** Cookie analítica de proveedor del catálogo antes de elegir: acredita `tracker_storage_before_choice_v1` (L1). */
const ANALYTICS_BEFORE_CHOICE = annotateBrowserObservationWithRecognition({
  observedAt: T, pageLoad: "complete",
  cookies: [{ name: "_sa", domain: "stats.example.net", secure: true, httpOnly: false, sameSite: "none", session: false, setBy: "unknown" }],
  webStorage: [], thirdPartyRequests: [],
}, SITE, CATALOG);

type Options = Parameters<typeof assemblePublicAuditBaselineAggregateV2>[0];
function aggregate(overrides: Partial<Options> & { capture?: PublicAuditBaselineCaptureInputV2 }) {
  return assemblePublicAuditBaselineAggregateV2({
    capture: completeCapture(), reportId: randomUUID(), startedAt: "2026-12-15T10:00:00.000Z",
    completedAt: "2026-12-15T10:00:10.000Z", createId: randomUUID, ...overrides,
  });
}
const STAGE_NORMAL_FLOW = { status: "applicable" as const, motive: "unexempt_cookies_normal_flow" as const };
const STAGE_LOCATED = { status: "applicable" as const, motive: "consent_control_located" as const };
const NO_NOTICE = {
  version: 1 as const, visible: "no" as const, appearedAfterMs: null, observedMs: 5000, visibleWithoutScrolling: null,
  options: [], trackingOrder: "tracking_without_notice" as const, loadsAgree: true,
};
const ABSENCE_EVIDENCE = {
  loads: ([1, 2] as const).map((load) => ({
    load, equivalentLayer: false,
    images: [{ region: "bottom" as const, sha256: "a".repeat(64) }, { region: "center" as const, sha256: "b".repeat(64) }],
  })),
};
const VISIBLE_NOTICE = {
  version: 1 as const, visible: "yes" as const, appearedAfterMs: 100, observedMs: 5000, visibleWithoutScrolling: true,
  options: ["accept" as const, "reject" as const], trackingOrder: "no_tracking_cookies" as const, loadsAgree: true,
};

type Score = Extract<ReturnType<typeof aggregate>["report"]["score"], { methodology: string }>;
const scoreOf = (result: ReturnType<typeof aggregate>) => result.report.score as Score;

type Tampered = { scoreV3?: unknown; scoreV4?: unknown; rubric: Record<string, unknown>; score: Record<string, unknown> };

describe("composición real con la nota única", () => {
  it("el informe nuevo se escribe con la rúbrica V4 y una sola cifra global", () => {
    const { report } = aggregate({ consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false, securityDimension: true });
    expect(report.rubricVersion).toBe("public-audit-rubric-v4");
    expect(report.score).toMatchObject({ methodology: "Metodología V3", rubricVersion: "public-audit-rubric-v4" });
    expect(report).not.toHaveProperty("scoreV3");
    expect(report).not.toHaveProperty("scoreV4");
    expect(Object.keys(report.rubric).sort()).toEqual(["groups", "rubricVersion"]);
    expect(report.score).not.toHaveProperty("severityCaps");
    expect(parsePublicAuditPublicReportV2(structuredClone(report))).toEqual(report);
  });

  it.each([
    ["scoreV3", (report: Tampered) => { report.scoreV3 = { score: 91 }; }],
    ["scoreV4", (report: Tampered) => { report.scoreV4 = { score: 91 }; }],
    ["rubric.score", (report: Tampered) => { report.rubric.score = 91; }],
    ["score.severityCaps", (report: Tampered) => { report.score.severityCaps = []; }],
    ["otra score.value", (report: Tampered) => { report.score.value = report.score.value === 91 ? 90 : 91; }],
  ])("un informe nuevo con una segunda cifra global (%s) se rechaza", (_name, tamper) => {
    const { report } = aggregate({ consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false, securityDimension: true });
    const copy = structuredClone(report) as unknown as Tampered;
    tamper(copy);
    expect(() => parsePublicAuditPublicReportV2(copy)).toThrow("public_audit_public_report_v2_invalid");
  });

  it("sin aviso y sin imagen no hay tope; con el aviso visible, resta sin tope", () => {
    const common = { capture: completeCapture({ browser: ANALYTICS_BEFORE_CHOICE }), nonExemptCookiesBeforeChoice: true,
      securityDimension: true };
    const absent = scoreOf(aggregate({ ...common, consentStage: STAGE_NORMAL_FLOW, consentNotice: {
      ...VISIBLE_NOTICE, visible: "no", appearedAfterMs: null, visibleWithoutScrolling: null, options: [],
      trackingOrder: "tracking_without_notice" } }));
    expect(absent.appliedCap).toBeNull();
    expect(absent.dimensions.legal).toEqual({ status: "scored", score: 50 });
    // Con imagen de cada carga: tope 39, y el informe lleva solo los hashes, que los lectores aceptan.
    const noNotice = { ...common, consentStage: STAGE_NORMAL_FLOW, consentNotice: NO_NOTICE };
    const report = aggregate({ ...noNotice, visualAbsenceEvidence: ABSENCE_EVIDENCE }).report;
    expect((report.score as Score).appliedCap).toMatchObject({ maximum: 39, reason: "no_notice_non_exempt_cookies" });
    expect(report.visualEvidence?.images).toHaveLength(4);
    expect(parsePublicAuditPublicReportV2(structuredClone(report))).toEqual(report);
    const visible = scoreOf(aggregate({ ...common, consentStage: STAGE_LOCATED,
      consentNotice: { ...VISIBLE_NOTICE, trackingOrder: "tracking_after_notice" } }));
    expect(visible.appliedCap).toBeNull();
    expect(visible.controls.find(({ controlId }) => controlId === "L1")).toMatchObject({ status: "failed", deduction: 50 });
    // Controles localizados, capa equivalente o una carga sin imagen: ni tope ni hashes.
    for (const unaccredited of [
      { consentStage: STAGE_LOCATED, visualAbsenceEvidence: ABSENCE_EVIDENCE },
      { visualAbsenceEvidence: { loads: [ABSENCE_EVIDENCE.loads[0]!] } },
      { visualAbsenceEvidence: { loads: [ABSENCE_EVIDENCE.loads[0]!,
        { ...ABSENCE_EVIDENCE.loads[1]!, equivalentLayer: true }] } },
    ]) {
      const without = aggregate({ ...noNotice, ...unaccredited }).report;
      expect((without.score as Score).appliedCap).toBeNull();
      expect(without).not.toHaveProperty("visualEvidence");
    }
    // Hashes sin el tope que acreditan: informe rechazado.
    const uncapped = aggregate(noNotice).report;
    expect(() => parsePublicAuditPublicReportV2({ ...structuredClone(uncapped), visualEvidence: report.visualEvidence }))
      .toThrow("public_audit_public_report_v2_invalid");
  });

  it("Seguridad con 2 de 6 controles medidos y sin fallo no se evalúa; el informe no tiene una cifra inventada", () => {
    const score = scoreOf(aggregate({ consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false, securityDimension: true }));
    expect(score.dimensions.security).toEqual({ status: "not_evaluated" });
  });

  it("el aviso visible hace superado L3; sin medirlo queda no evaluado", () => {
    const l3 = (extra: Parameters<typeof aggregate>[0]) =>
      scoreOf(aggregate(extra)).controls.find(({ controlId }) => controlId === "L3")?.status;
    expect(l3({ consentStage: STAGE_LOCATED, consentNotice: VISIBLE_NOTICE })).toBe("passed");
    expect(l3({ consentStage: STAGE_LOCATED })).toBe("not_evaluated");
  });
});
