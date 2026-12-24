/**
 * Descripciones concretas de la exposición HTTP que puede topar `https_redirect_missing` (dictamen 34, prevalece sobre
 * el 31; literales aprobados). Una 3xx a `http://` sola no es exposición; HTTP→HTTP a otro host es un hecho técnico
 * sin tope. Ver agentic-guidelines/desarrollo-seguro/public-audit-v2-transport-findings.md.
 * - served_over_http (C1): contenido servido por HTTP sin redirigir.
 * - navigation_ends_http (C2): la navegación a la portada termina en HTTP.
 * - https_redirects_to_http (C3): la portada pedida por HTTPS redirige a HTTP.
 */
export const HTTPS_EXPOSURE_DEFICIENCIES_V1 = {
  served_over_http: "la portada del sitio se sirve por HTTP, sin cifrar y sin redirección a HTTPS",
  navigation_ends_http: "la navegación a la portada termina en una dirección HTTP, sin cifrar",
  https_redirects_to_http: "la portada pedida por HTTPS redirige a una dirección HTTP, sin cifrar",
} as const;

/** Descripción del caso C1, que es el que el worker acredita hoy. */
export const HTTPS_REDIRECT_MISSING_DEFICIENCY_V1 = HTTPS_EXPOSURE_DEFICIENCIES_V1.served_over_http;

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
