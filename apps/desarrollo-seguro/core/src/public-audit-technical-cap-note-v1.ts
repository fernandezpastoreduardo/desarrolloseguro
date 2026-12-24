/**
 * Descripción concreta del tope `https_redirect_missing` (dictamen 31, provisional hasta revisión del abogado; ver
 * agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md).
 */
export const HTTPS_REDIRECT_MISSING_DEFICIENCY_V1 =
  "la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS";

/**
 * Nota de tope técnico visible en la presentación (dictamen 31). Solo se usa detrás de la bandera de la nota V3:
 * la presentación todavía no pinta topes, así que este módulo fija el texto literal y valida el valor del tope y la
 * descripción concreta de la deficiencia. No hay descripción por defecto: una descripción vacía es un error.
 */
export function buildPublicAuditTechnicalCapNoteV1(cap: number, deficiency: string): string {
  if (!Number.isInteger(cap) || cap < 1 || cap > 100 || deficiency.trim().length === 0) {
    throw new Error("public_audit_technical_cap_note_invalid");
  }
  return `La evaluación global está limitada a un máximo de ${cap} sobre 100 por una deficiencia técnica acreditada: ${deficiency}. Este tope se aplica al comportamiento observado en el host y flujo examinados.`;
}
