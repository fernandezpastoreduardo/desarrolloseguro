/**
 * Contexto de página de una carga para el reconocedor de cookies (dictamen 20; decisión 2026-12-23).
 * Enlaza un reconocedor con las señales observadas en esa carga, sin cambiar sus reglas.
 */
import type { TrackerCookieRecognizer } from "./privacy-tracker-catalog.js";
import type { PrivacyTrackerPageContext } from "./privacy-tracker-catalog-types.js";

export const NO_PAGE_CONTEXT: PrivacyTrackerPageContext = Object.freeze({ signals: Object.freeze([]) });

/** Reconocedor que aplica siempre el mismo contexto de página. */
export function bindPageContext(recognizer: TrackerCookieRecognizer, context: PrivacyTrackerPageContext): TrackerCookieRecognizer {
  return {
    classifyTrackerCookie: (cookieName, cookieDomain, siteHostname) =>
      recognizer.classifyTrackerCookie(cookieName, cookieDomain, siteHostname, context),
  };
}
