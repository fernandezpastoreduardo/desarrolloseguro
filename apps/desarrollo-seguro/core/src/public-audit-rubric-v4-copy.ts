/**
 * Textos de la nota parcial V4 (DIC40D; spec `public-audit-v4-partial-score.md`). Literales exactos del dictamen 40 (B3, P3,
 * P7) y del dictamen 16 §16.6 (P8). No se añade texto legal propio: los literales que faltan quedan pendientes del abogado.
 */
import { PUBLIC_AUDIT_RUBRIC_V4 } from "./public-audit-rubric-v4-score.js";

export const PROVISIONAL_LABEL = "Provisional";
export const PROVISIONAL_NOTE_TEXT = "Nota calculada con las comprobaciones que se pudieron evaluar.";

/** Cobertura visible (P7): «N de M comprobaciones resueltas». */
export function coverageText(resolvedChecks: number, totalChecks: number): string {
  return `Cobertura: ${resolvedChecks} de ${totalChecks} comprobaciones resueltas.`;
}

/** P3: texto cuando la cobertura no alcanza el mínimo. */
export const NO_SCORE_COVERAGE_TEXT =
  "Sin nota. No se ha alcanzado la cobertura mínima necesaria para calcular una nota provisional.";

/** P8: informes de la versión anterior de la metodología. */
export const PREVIOUS_METHODOLOGY_LABEL = "Metodología anterior";
export const PREVIOUS_METHODOLOGY_TEXT =
  "Nota calculada con una versión anterior de la metodología de DesarrolloSeguro. No es directamente comparable con las notas obtenidas mediante la metodología actual.";

/** B3: textos de topes por hallazgo jurídico acreditado. */
export const CAP_TEXT_39 =
  "La evaluación global está limitada a un máximo de 39 sobre 100 por un hallazgo jurídico acreditado relacionado con la obtención del consentimiento previo, conforme a los criterios de evaluación de DesarrolloSeguro.";
export const CAP_TEXT_50_INFORMATIVE =
  "La evaluación global está limitada a un máximo de 50 sobre 100 por un hallazgo jurídico acreditado relacionado con el deber de información, conforme a los criterios de evaluación de DesarrolloSeguro.";

const VERSIONES_CONOCIDAS = new Set(["public-audit-rubric-v2", "public-audit-rubric-v3", PUBLIC_AUDIT_RUBRIC_V4]);

/**
 * P8: etiqueta de metodología para una versión. Informes de versiones anteriores llevan «Metodología anterior»; la versión
 * nueva no lleva etiqueta. Una versión desconocida falla en lugar de etiquetarse en silencio.
 */
export function methodologyLabelFor(rubricVersion: string): string | null {
  if (!VERSIONES_CONOCIDAS.has(rubricVersion)) throw new Error("public_audit_rubric_version_unknown");
  return rubricVersion === PUBLIC_AUDIT_RUBRIC_V4 ? null : PREVIOUS_METHODOLOGY_LABEL;
}
