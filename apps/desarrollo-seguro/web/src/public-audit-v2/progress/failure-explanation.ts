import {
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES,
  publicAuditV2FailureCategoryText,
  type PublicAuditV2FailureCategory,
} from "@desarrolloseguro/core/public-audit-v2-failure-category";

// Literales del dictamen 26-27-28 (26.2.b y 27.7), aprobados por el abogado. No se redactan textos nuevos.
export const FAILURE_COMMON_PHRASE = "El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.";
export const FAILURE_NO_REPORT_TEXT = "De este intento no se emite informe ni nota.";

export type FailureExplanation = {
  /** Causa: literal aprobado de la categoría o el texto genérico. */
  cause: string;
  /** Frase común: solo cuando el fallo impide concluir sobre el sitio. */
  commonPhrase: string | null;
  noReport: string;
};

/** Texto del trabajo fallido según su categoría cerrada; `null` (trabajo anterior a T7a) es causa no determinada. */
export function explainFailure(category: PublicAuditV2FailureCategory | null): FailureExplanation {
  const blocksConclusion = category === null || PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES.has(category);
  return {
    cause: publicAuditV2FailureCategoryText(category),
    commonPhrase: blocksConclusion ? FAILURE_COMMON_PHRASE : null,
    noReport: FAILURE_NO_REPORT_TEXT,
  };
}
