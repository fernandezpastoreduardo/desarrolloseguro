/**
 * Nota de tope técnico visible en la presentación (dictamen 24 y dictamen 38 p.6: «deficiencia técnica acreditada»). Solo se usa detrás de la bandera de la nota V3:
 * la presentación todavía no pinta topes, así que este módulo fija el texto literal y valida el valor del tope.
 */
export function buildPublicAuditTechnicalCapNoteV1(cap: number): string {
  if (!Number.isInteger(cap) || cap < 1 || cap > 100) {
    throw new Error("public_audit_technical_cap_note_invalid");
  }
  return `La evaluación global está limitada a un máximo de ${cap} sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.`;
}
