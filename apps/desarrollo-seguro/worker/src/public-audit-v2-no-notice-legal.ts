import {
  PUBLIC_AUDIT_SOURCES_V2,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
  PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
  type PublicAuditPublishedLegalConsequenceV1,
  type PublicAuditSourceV1,
} from "@desarrolloseguro/core";

/**
 * Base legal de la regla de ausencia de aviso (dictamen #10, sección 1 y 2; spec
 * `public-audit-v2-no-notice-cookies.md`, R4 a R7). Reutiliza la fuente `es-lssi` del catálogo de fuentes V2, igual que
 * la regla A: art. 38.4.g (tipificación leve), art. 39.1.c (máximo de 30.000 €) y art. 43.1 (AEPD).
 * El art. 22.2 es el deber incumplido y aparece en el texto literal; no genera una provisión sancionable propia.
 */
export const PUBLIC_AUDIT_V2_NO_NOTICE_CONDUCT_CODE = "unexempt_cookies_without_visible_consent" as const;
export const PUBLIC_AUDIT_V2_NO_NOTICE_MAXIMUM_FINE_EUR = 30_000 as const;

/** Fuente `es-lssi` del catálogo V2. Lanza si el catálogo no la contiene: no hay cifras de otra norma de respaldo. */
export function publicAuditV2NoNoticeLegalSource(): PublicAuditSourceV1 {
  const source = PUBLIC_AUDIT_SOURCES_V2.sources.find(({ sourceRef, version }) =>
    sourceRef === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1 && version === PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1);
  if (!source) throw new Error("public_audit_no_notice_legal_source_missing");
  return { ...source };
}

/** Consecuencia legal publicada del hallazgo: infracción leve, máximo 30.000 €, competencia de la AEPD. */
export function buildPublicAuditV2NoNoticeLegalConsequence(findingId: string): PublicAuditPublishedLegalConsequenceV1 {
  return {
    findingId,
    conductCode: PUBLIC_AUDIT_V2_NO_NOTICE_CONDUCT_CODE,
    provisions: [{
      lawCode: PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1,
      version: PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_VERSION_V1,
      article: "38.4.g",
      classification: "administrative_offence",
      competentAuthority: { code: "aepd", sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1] },
      actionRouteCode: "ex_officio_or_complaint",
      sanction: {
        currency: "EUR",
        minimumAmount: null,
        maximumAmount: PUBLIC_AUDIT_V2_NO_NOTICE_MAXIMUM_FINE_EUR,
        percentageOfTurnover: null,
        conditionCodes: ["not_specified_in_source"],
      },
      sourceRefs: [PUBLIC_AUDIT_TRACKER_STORAGE_LEGAL_SOURCE_REF_V1],
      reviewedAt: publicAuditV2NoNoticeLegalSource().reviewedAt,
    }],
  };
}
