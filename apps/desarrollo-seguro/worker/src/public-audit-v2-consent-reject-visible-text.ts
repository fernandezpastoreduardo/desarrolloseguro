/**
 * El identificador DOM de un CMP sirve para encontrar el botón, pero manda su texto visible (central, lote 12): si el
 * texto es un sustituto o dice aceptar, el botón no se trata como rechazo. Sin texto legible, vale el identificador.
 */
import { PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2 } from "@desarrolloseguro/core/public-audit-published-consent-notice-v2";
import { normalizePublicAuditV2ControlName as normalize } from "./public-audit-v2-consent-reject-normalize.js";

const SUBSTITUTES = new Set(Object.values(PUBLISHED_CONSENT_NOTICE_SUBSTITUTES_V2).flat().map(normalize));
/** Patrón sobre texto en minúsculas y sin tildes; la sonda del aviso lo usa dentro de la página. */
export const REJECT_ID_CONTRADICTION_PATTERN = "^(aceptar|acepto|acceptar|accept|allow|agree|permitir|permetre|onartu)\\b";
const ACCEPTS = new RegExp(REJECT_ID_CONTRADICTION_PATTERN, "u");

export function rejectDomIdAllowsText(text: string): boolean {
  const name = normalize(text);
  return name === "" || (!SUBSTITUTES.has(name) && !ACCEPTS.test(name.normalize("NFD").replace(/\p{M}+/gu, "")));
}
