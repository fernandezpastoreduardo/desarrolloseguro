import {
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE,
  PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES,
  PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE,
  publicAuditV2FailureCategoryText,
  type PublicAuditV2FailureCategory,
} from "@desarrolloseguro/core/public-audit-v2-failure-category";

// Literales de los dictámenes 26-27-28 y 29 (A), aprobados por el abogado. No se redactan textos nuevos.
export const FAILURE_COMMON_PHRASE = PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE;
export const FAILURE_NO_REPORT_TEXT = "De este intento no se emite informe ni nota.";

export type FailureExplanation = {
  /** Causa: literal aprobado de la categoría o el texto genérico. */
  cause: string;
  /** Frase común: solo cuando el fallo impide concluir y el literal de la causa aún no la incluye (sin duplicados). */
  commonPhrase: string | null;
  noReport: string;
};

/** Texto del trabajo fallido según su categoría cerrada; `null` (trabajo anterior a T7a) es causa no determinada. */
export function explainFailure(category: PublicAuditV2FailureCategory | null): FailureExplanation {
  const blocksConclusion = category === null || PUBLIC_AUDIT_V2_FAILURE_COMMON_PHRASE_CATEGORIES.has(category);
  const causeCarriesPhrase = category !== null && PUBLIC_AUDIT_V2_FAILURE_TEXTS_WITH_COMMON_PHRASE.has(category);
  return {
    cause: publicAuditV2FailureCategoryText(category),
    commonPhrase: blocksConclusion && !causeCarriesPhrase ? FAILURE_COMMON_PHRASE : null,
    noReport: FAILURE_NO_REPORT_TEXT,
  };
}
