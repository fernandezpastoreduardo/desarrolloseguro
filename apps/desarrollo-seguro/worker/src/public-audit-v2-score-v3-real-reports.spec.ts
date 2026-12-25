import { describe, expect, it } from "vitest";
import type { PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core/public-audit-performance-measurement-v1";
import { publishPublicAuditScoreV3 } from "./public-audit-v2-score-v3-publication.js";
import { buildPublicAuditScoreV3PublicationSource } from "./public-audit-v2-score-v3-source.js";

/**
 * Informes reales del 2026-12-25 (pila de contenedores con 78f87724): heraldo.es y grumphya.com daban «Completo 100»
 * con el consentimiento «No concluyente» y sin observación posterior al rechazo; casarurallola.com, 50 con el rechazo
 * sin observar. Los estados de entrada (etapa de consentimiento, rechazo observado, grupos de hechos) son los de esos
 * informes. Dictámenes 40 P3/P9 y 41 §6: solo suma lo observado; por debajo del 50 % del peso, sin nota.
 */
const metrics = { fcpMs: 1, lcpMs: 1, tbtMs: 1, cls: 0, ttfbMs: 1, transferBytes: 1 };
const performance = (score: number): PublicAuditPerformanceMeasurementV1[] => [
  { evidenceRef: "perf-m", profile: "mobile", throttling: "mobile_slow_4g_cpu4x", observedAt: "2026-12-25T13:00:00.000Z",
    scoringVersion: "scan-performance-v1", status: "measured", metrics, score },
  { evidenceRef: "perf-d", profile: "desktop", throttling: "none", observedAt: "2026-12-25T13:00:00.000Z",
    scoringVersion: "scan-performance-v1", status: "measured", metrics, score },
];

describe("nota V3 con los estados de informes reales", () => {
  it.each(["heraldo.es", "grumphya.com"])("%s: consentimiento no concluyente y rechazo sin observar → Sin nota, no 100", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], performanceMeasurements: performance(100),
      consentStage: "indeterminate", nonExemptCookiesBeforeChoice: null, afterRejectObserved: false,
    });
    expect(source.dimensions).toEqual({
      privacy: { status: "not_evaluated" }, legal: { status: "not_evaluated" }, performance: { status: "scored", score: 100 },
    });
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source }))
      .toMatchObject({ score: null, unavailableReason: "no_evaluable_dimensions", appliedCap: null });
  });

  it("casarurallola.com: el hallazgo acreditado de almacenamiento previo mantiene Legal puntuada y su tope; Privacidad no se inventa", () => {
    const findingId = "123e4567-e89b-42d3-a456-426614174900";
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [{ factGroupRef: "g-store", causalRuleRef: "tracker_storage_before_choice_v1" }],
      rubricGroups: [{ factGroupRef: "g-store", severity: "grave", consequencePenalty: 50, distributionPenalty: 0, findingIds: [findingId] }],
      performanceMeasurements: performance(98),
      consentStage: "applicable", consentStageMotive: "consent_control_located", nonExemptCookiesBeforeChoice: true, afterRejectObserved: false,
    });
    expect(source.dimensions).toMatchObject({ privacy: { status: "not_evaluated" }, legal: { status: "scored", score: 50 } });
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source }))
      .toMatchObject({ score: 50, appliedCap: 50, provisional: true, completeness: "partial" });
  });

  it("bigmat.es: consentimiento no concluyente con rechazo observado → Legal no evaluada, Privacidad puntuada", () => {
    const source = buildPublicAuditScoreV3PublicationSource({
      factGroups: [], rubricGroups: [], performanceMeasurements: performance(84),
      consentStage: "indeterminate", nonExemptCookiesBeforeChoice: null, afterRejectObserved: true,
    });
    expect(source.dimensions).toMatchObject({ privacy: { status: "scored", score: 100 }, legal: { status: "not_evaluated" } });
    expect(publishPublicAuditScoreV3({ essentialObservation: "complete", source }))
      .toMatchObject({ provisional: true, completeness: "partial" });
  });
});
