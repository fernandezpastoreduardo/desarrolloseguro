import { describe, expect, it } from "vitest";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";

const ID_A = "123e4567-e89b-42d3-a456-426614174901";
const ID_B = "123e4567-e89b-42d3-a456-426614174900";
const rubric = (factGroupRef: string, severity: "none" | "low" | "moderate" | "grave" | "critical", consequencePenalty: number, findingIds: string[]) =>
  ({ factGroupRef, severity, consequencePenalty, distributionPenalty: 0, findingIds });

describe("buildPublicAuditScoreV3PublicationSource", () => {
  it("honestidad de las dimensiones: solo suma lo observado (dictámenes 40 P9 y 41 §6)", () => {
    const base = { factGroups: [], rubricGroups: [] };
    // Consentimiento resuelto y rechazo observado: los controles se evaluaron y no hubo hallazgo, 100 legítimo.
    expect(buildPublicAuditScoreV3PublicationSource({ ...base, consentStage: "applicable", afterRejectObserved: true }).dimensions)
      .toMatchObject({ privacy: { status: "scored", score: 100 }, legal: { status: "scored", score: 100 } });
    // Consentimiento no concluyente: Legal «No evaluada» aunque el rechazo se observara; Privacidad sí se puntúa.
    expect(buildPublicAuditScoreV3PublicationSource({ ...base, consentStage: "indeterminate", afterRejectObserved: true }).dimensions)
      .toMatchObject({ privacy: { status: "scored", score: 100 }, legal: { status: "not_evaluated" } });
    // Consentimiento resuelto pero rechazo sin observar: Legal con 2 de 3 controles se puntúa; Privacidad (1 de 4) no.
    expect(buildPublicAuditScoreV3PublicationSource({ ...base, consentStage: "applicable" }).dimensions)
      .toMatchObject({ privacy: { status: "not_evaluated" }, legal: { status: "scored", score: 100 } });
    // «No aplica»: no hay nada que rechazar, los controles posteriores al rechazo no cuentan en contra.
    expect(buildPublicAuditScoreV3PublicationSource({ ...base, consentStage: "not_applicable" }).dimensions)
      .toMatchObject({ privacy: { status: "scored", score: 100 }, legal: { status: "scored", score: 100 } });
  });

  it("sin grupos y sin consentimiento ni rechazo observados: ninguna dimensión se puntúa (no hay 100 por no haber hallazgos)", () => {
    expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [] })).toEqual({
      dimensions: {
        privacy: { status: "not_evaluated" },
        legal: { status: "not_evaluated" },
        performance: { status: "not_evaluated" },
      },
      consentStage: "indeterminate",
      nonExemptCookiesBeforeChoice: null,
      activeFindings: [],
    });
  });

  it("reparte la penalización grave de almacenamiento antes de elegir a legal y activa el tope de 50 con su hallazgo", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [{ factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" }],
      rubricGroups: [rubric("g-store", "grave", 50, [ID_A, ID_B])],
      consentStage: "applicable",
      consentStageMotive: "unexempt_cookies_normal_flow",
      nonExemptCookiesBeforeChoice: true,
      afterRejectObserved: true,
    });
    expect(source.dimensions.legal).toEqual({ status: "scored", score: 50 });
    expect(source.dimensions.privacy).toEqual({ status: "scored", score: 100 });
    expect(source.activeFindings).toEqual([{ findingRef: ID_B, capReason: "no_notice_non_exempt_cookies" }]);
  });

  it("no activa tope con gravedad moderada o baja, ni con otras reglas", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [
        { factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" },
        { factGroupRef: "g-req", causalRuleRef: "tracker_request_after_reject_v1" },
      ],
      rubricGroups: [rubric("g-store", "moderate", 8, [ID_A]), rubric("g-req", "grave", 50, [ID_B])],
      afterRejectObserved: true,
    });
    expect(source.activeFindings).toEqual([]);
    expect(source.dimensions.privacy).toEqual({ status: "scored", score: 50 });
  });

  it("pasa las filas de rendimiento a la dimensión de rendimiento", () => {
    const metrics = { fcpMs: 1, lcpMs: 1, tbtMs: 1, cls: 0, ttfbMs: 1, transferBytes: 1 };
    const rows: PublicAuditPerformanceMeasurementV1[] = [
      { evidenceRef: "perf-m", profile: "mobile", throttling: "mobile_slow_4g_cpu4x", observedAt: "2026-12-22T10:00:00.000Z",
        scoringVersion: "scan-performance-v1", status: "measured", metrics, score: 70 },
      { evidenceRef: "perf-d", profile: "desktop", throttling: "none", observedAt: "2026-12-22T10:00:00.000Z",
        scoringVersion: "scan-performance-v1", status: "measured", metrics, score: 91 },
    ];
    const source = buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [], performanceMeasurements: rows });
    expect(source.dimensions.performance).toEqual({ status: "scored", score: 81 });
  });
});

describe("buildPublicAuditScoreV3PublicationSource: etapa de consentimiento publicada (T5c, PR 2)", () => {
  it("pasa el estado publicado de la etapa de consentimiento a la nota sin traducción", () => {
    for (const state of ["not_applicable", "applicable", "indeterminate"] as const) {
      expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [], consentStage: state }).consentStage).toBe(state);
    }
  });

  it("sin etapa publicada, la etapa de consentimiento sigue indeterminada", () => {
    expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [] }).consentStage).toBe("indeterminate");
  });
});

describe("buildPublicAuditScoreV3PublicationSource: señal de ausencia (T5c, «Señal interna»)", () => {
  it("pasa true, false y null de la señal interna a la fuente", () => {
    for (const value of [true, false, null] as const) {
      expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [], nonExemptCookiesBeforeChoice: value })
        .nonExemptCookiesBeforeChoice).toBe(value);
    }
  });

  it("sin señal, la fuente la marca como no determinable (null)", () => {
    expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [] }).nonExemptCookiesBeforeChoice).toBeNull();
  });
});

describe("buildPublicAuditScoreV3PublicationSource: tope L1 verificado en la ruta V3 sin Seguridad (SEC4W-6, dictamen 37 p.1)", () => {
  const STORE_GRAVE = {
    factGroups: [{ factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" }],
    rubricGroups: [rubric("g-store", "grave", 50, [ID_A])],
  };
  const CAP_39 = [{ findingRef: ID_A, capReason: "no_notice_non_exempt_cookies" }];
  const CAP_50 = [{ findingRef: ID_A, capReason: "non_exempt_installation_visible_or_indeterminate" }];

  it("sin motivo publicado de la etapa, el tope L1 no se aplica aunque la instalación sea grave y reproducible", () => {
    expect(buildPublicAuditScoreV3PublicationSource({ ...STORE_GRAVE, consentStage: "applicable", nonExemptCookiesBeforeChoice: true })
      .activeFindings).toEqual([]);
  });

  it("sin reproducibilidad (cookies no exentas no concordantes o nulas), el tope L1 no se aplica", () => {
    for (const value of [null, false] as const) {
      expect(buildPublicAuditScoreV3PublicationSource({
        ...STORE_GRAVE,
        consentStage: "applicable",
        consentStageMotive: "unexempt_cookies_normal_flow",
        nonExemptCookiesBeforeChoice: value,
      }).activeFindings).toEqual([]);
    }
  });

  it("con mecanismo visible comprobado (consent_control_located) el tope es 50", () => {
    expect(buildPublicAuditScoreV3PublicationSource({
      ...STORE_GRAVE,
      consentStage: "applicable",
      consentStageMotive: "consent_control_located",
      nonExemptCookiesBeforeChoice: true,
    }).activeFindings).toEqual(CAP_50);
  });

  it("con resultado indeterminado (etapa indeterminada) no hay tope: solo topa un hallazgo acreditado", () => {
    expect(buildPublicAuditScoreV3PublicationSource({
      ...STORE_GRAVE,
      consentStage: "indeterminate",
      consentStageMotive: "ambiguous_consent_control",
      nonExemptCookiesBeforeChoice: null,
    }).activeFindings).toEqual([]);
  });

  it("la política de cookies no localizada NO cuenta como ausencia de mecanismo visible: no activa el tope", () => {
    expect(buildPublicAuditScoreV3PublicationSource({
      ...STORE_GRAVE,
      consentStage: "applicable",
      consentStageMotive: "cookie_policy_not_located",
      nonExemptCookiesBeforeChoice: true,
    }).activeFindings).toEqual([]);
  });

  it("con etapa no aplicable, el tope L1 no se aplica", () => {
    expect(buildPublicAuditScoreV3PublicationSource({
      ...STORE_GRAVE,
      consentStage: "not_applicable",
      consentStageMotive: "no_unexempt_cookies_two_loads",
      nonExemptCookiesBeforeChoice: true,
    }).activeFindings).toEqual([]);
  });

  it("con ausencia de mecanismo comprobada y reproducible, el tope es 39", () => {
    expect(buildPublicAuditScoreV3PublicationSource({
      ...STORE_GRAVE,
      consentStage: "applicable",
      consentStageMotive: "unexempt_cookies_normal_flow",
      nonExemptCookiesBeforeChoice: true,
    }).activeFindings).toEqual(CAP_39);
  });

  it("el tope TLS y el de HTTP no dependen del tope L1 y siguen aplicándose sin etapa publicada", () => {
    const findings = [
      { findingId: ID_B, findingCode: "https_redirect_missing", severity: "grave", status: "accredited" },
    ] as never;
    expect(buildPublicAuditScoreV3PublicationSource({ factGroups: [], rubricGroups: [], findings }).activeFindings)
      .toEqual([{ findingRef: ID_B, capReason: "https_redirect_missing" }]);
  });
});

