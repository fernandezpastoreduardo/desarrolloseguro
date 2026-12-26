/** Bloque «Tratamiento previo a la elección» (dictámenes 49, 52 y 53). */
import type { PublicAuditAttemptedCategoryV1 } from "@desarrolloseguro/core";

export const CLARITY_BEFORE_CHOICE_TITLE = "Tratamiento previo a la elección";

/** `{datos}` son las categorías leídas en el envío abortado; nunca valores. Literales del dictamen 53, punto 6. */
export function clarityAttemptFact(categories: readonly PublicAuditAttemptedCategoryV1[]): string {
  if (categories.length === 0) {
    return "Antes de cualquier interacción, la página intentó enviar una petición a Microsoft Clarity. El análisis bloqueó "
      + "el envío y no pudo determinar su contenido. Este hecho no acredita que Microsoft recibiera datos.";
  }
  return "Antes de cualquier interacción con la web o con su aviso de consentimiento, la página intentó enviar a Microsoft "
    + `Clarity ${observedData(categories)}. El análisis bloqueó el envío antes de que llegara al destinatario. Este hecho `
    + "no acredita que Microsoft recibiera esos datos.";
}

function observedData(categories: readonly PublicAuditAttemptedCategoryV1[]): string {
  const found = new Set(categories);
  const url = found.has("page_url");
  const title = found.has("page_title");
  const parts = [
    url && title ? "la URL y el título de la página" : url ? "la URL de la página" : title ? "el título de la página" : null,
    found.has("browser_device") ? "datos del navegador y del dispositivo" : null,
    found.has("page_content") ? "contenido o estructura de la página" : null,
    found.has("user_session_ids") ? "identificadores de usuario y sesión" : null,
  ].filter((part): part is string => part !== null);
  const last = parts.pop()!;
  return parts.length === 0 ? last : `${parts.join(", ")} ${last.startsWith("i") ? "e" : "y"} ${last}`;
}

export const CLARITY_BEFORE_CHOICE_PRECEPTS =
  "Preceptos potencialmente aplicables: art. 22.2 LSSI; arts. 5.1.a, b y c y 6 RGPD; arts. 12 y 13 RGPD si la "
  + "información previa es insuficiente. Autoridad competente: AEPD.";
