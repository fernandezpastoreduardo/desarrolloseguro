/**
 * Nota de tope técnico visible en la presentación (dictamen #21 D; dictamen 40, B3: «deficiencia técnica acreditada»).
 * Este módulo fija el texto literal y valida el valor del tope; la web la usa cuando el hallazgo del tope es técnico.
 */
export function buildPublicAuditTechnicalCapNoteV1(cap: number): string {
  if (!Number.isInteger(cap) || cap < 1 || cap > 100) {
    throw new Error("public_audit_technical_cap_note_invalid");
  }
  return `La evaluación global está limitada a un máximo de ${cap} sobre 100 por una deficiencia técnica acreditada, conforme a los criterios de evaluación de DesarrolloSeguro.`;
}
