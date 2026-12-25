/** Bloque «Tratamiento previo a la elección» (dictámenes 49 y 52). Literal textual del intento bloqueado, dictamen 52. */
import type { PublicAuditAttemptedCategoryV1 } from "@desarrolloseguro/core";

export const CLARITY_BEFORE_CHOICE_TITLE = "Tratamiento previo a la elección";

/** `{datos}` son las categorías leídas en el envío abortado; nunca valores. */
export function clarityAttemptFact(categories: readonly PublicAuditAttemptedCategoryV1[]): string {
  return "Antes de cualquier interacción, la página generó una petición dirigida a Microsoft Clarity que contenía "
    + `${observedData(categories)}. El análisis bloqueó la comunicación antes de su entrega. Este resultado acredita un `
    + "intento de transmisión, pero no confirma la recepción efectiva por el tercero en esta observación.";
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
  const last = parts.pop();
  if (last === undefined) return "datos que el análisis no pudo determinar";
  return parts.length === 0 ? last : `${parts.join(", ")} ${last.startsWith("i") ? "e" : "y"} ${last}`;
}

export const CLARITY_BEFORE_CHOICE_PRECEPTS =
  "Preceptos potencialmente aplicables: art. 22.2 LSSI; arts. 5.1.a, b y c y 6 RGPD; arts. 12 y 13 RGPD si la "
  + "información previa es insuficiente. Autoridad competente: AEPD.";
