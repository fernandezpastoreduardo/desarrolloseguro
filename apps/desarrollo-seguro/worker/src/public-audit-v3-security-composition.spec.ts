/**
 * SEC4W: composición real del informe con la nota V3 con Seguridad encendida. Usa el agregado de línea base con
 * observación esencial completa (mismo recorrido que `public-audit-baseline-aggregate-v2.spec.ts`), sin red ni navegador
 * real. Datos sintéticos: ningún dato de sitio real.
 */
import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION } from "@desarrolloseguro/core/public-audit-current-rubric";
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
const SCORE_V3_SECURITY = { enabled: true as const, securityScore: true };
const STAGE_NORMAL_FLOW = { status: "applicable" as const, motive: "unexempt_cookies_normal_flow" as const };

describe("composición real con la nota V3 con Seguridad (SEC4W)", () => {
  it("con las banderas apagadas el informe no lleva scoreV3 ni dimensión de seguridad", () => {
    const { report } = aggregate({ consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" } });
    expect(Object.hasOwn(report, "scoreV3")).toBe(false);
    expect(Object.hasOwn(report, "securityDimension")).toBe(false);
  });

  it("la cobertura pondera cada control medido, no cada dimensión", () => {
    const { report } = aggregate({
      consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false,
      scoreV3: SCORE_V3_SECURITY, securityDimension: true,
    });
    // Medido: L1, L2 y L3 (legal 3/3 → 35); P2 y P4 (privacidad 2/4 → 17,5); P1 y P3 no (sin medición de identificadores).
    // Seguridad con 2 de 6 controles medidos (33 %, menos del 50 % del dictamen 31): no evaluada, peso 0. Rendimiento sin
    // medir. Cobertura (17,5 + 35) / 100 = 52,5 → 53. Con la versión anterior (m = n = 1) la cobertura sería 70 (35 + 35).
    expect(report.scoreV3).toMatchObject({ coverage: 53, completeness: "partial", provisional: true, totalChecks: 4 });
  });

  it("tope L1 de ausencia verificada (sin mecanismo visible y cookies no exentas concordantes): la nota queda limitada a 39", () => {
    const { report } = aggregate({
      capture: completeCapture({ browser: ANALYTICS_BEFORE_CHOICE }),
      consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: true,
      scoreV3: SCORE_V3_SECURITY, securityDimension: true,
    });
    expect(report.scoreV3).toMatchObject({ score: 39, appliedCap: 39 });
  });

  it("tope L1 con mecanismo visible (consent_control_located): el tope es 50, no 39", () => {
    const { report } = aggregate({
      capture: completeCapture({ browser: ANALYTICS_BEFORE_CHOICE }),
      consentStage: { status: "applicable", motive: "consent_control_located" }, nonExemptCookiesBeforeChoice: true,
      scoreV3: SCORE_V3_SECURITY, securityDimension: true,
    });
    expect(report.scoreV3).toMatchObject({ appliedCap: 50 });
    expect((report.scoreV3 as { score: number }).score).toBeLessThanOrEqual(50);
  });

  it("con la nota con Seguridad el informe se escribe con la rúbrica V3 y publica las tres dimensiones si se pide", () => {
    const { report } = aggregate({
      consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false,
      scoreV3: { ...SCORE_V3_SECURITY, publishDimensions: true }, securityDimension: true,
    });
    expect(report.rubricVersion).toBe("public-audit-rubric-v3");
    // La web decide el aviso «Rúbrica anterior» con esta constante: debe coincidir con la que publica el worker.
    expect(report.rubricVersion).toBe(PUBLIC_AUDIT_CURRENT_RUBRIC_VERSION);
    expect(report.rubric.rubricVersion).toBe("public-audit-rubric-v3");
    expect(Object.keys((report.scoreV3 as { dimensions: object }).dimensions).sort()).toEqual(["legal", "performance", "privacy"]);
  });

  it("sin la opción de Seguridad la rúbrica sigue siendo la V2 (salida idéntica con la bandera apagada)", () => {
    const { report } = aggregate({
      consentStage: STAGE_NORMAL_FLOW, nonExemptCookiesBeforeChoice: false,
      scoreV3: { enabled: true as const, publishDimensions: true }, securityDimension: true,
    });
    expect(report.rubricVersion).toBe("public-audit-rubric-v2");
  });

  it("con la etapa de consentimiento «no aplica», P3 sale del total de privacidad y sube la cobertura", () => {
    const common = { nonExemptCookiesBeforeChoice: false, scoreV3: SCORE_V3_SECURITY, securityDimension: true };
    const notApplicable = aggregate({ ...common, consentStage: { status: "not_applicable", motive: "no_unexempt_cookies_two_loads" } });
    const applicable = aggregate({ ...common, consentStage: STAGE_NORMAL_FLOW });
    expect((notApplicable.report.scoreV3 as { coverage: number }).coverage)
      .toBeGreaterThan((applicable.report.scoreV3 as { coverage: number }).coverage);
  });
});
