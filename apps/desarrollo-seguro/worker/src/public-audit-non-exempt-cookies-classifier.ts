/**
 * Clasificador puro de cookies no exentas instaladas en la primera carga (E4, T3).
 *
 * Cuenta solo las cookies que el catálogo de rastreadores existente reconoce como analíticas o publicitarias.
 * Las cookies técnicas o no reconocidas no cuentan. No observa nada: recibe nombre y dominio ya capturados.
 * Salida cerrada: total y recuento por categoría. Nunca devuelve nombres, valores ni dominios de cookies.
 */
import { classifyTrackerCookie, type PrivacyTrackerCatalog } from "./privacy-tracker-catalog.js";
import {
  NON_EXEMPT_COOKIE_CATEGORIES,
  nonExemptCategoryOf,
  type NonExemptCookieCategory,
} from "./public-audit-non-exempt-cookie-categories.js";

/** Cookie observada en la fase previa a elegir: solo lo necesario para reconocerla. */
export type NonExemptCookieObservation = {
  readonly name: string;
  readonly domain: string;
};

export type NonExemptCookieCount = {
  readonly total: number;
  readonly byCategory: Readonly<Record<NonExemptCookieCategory, number>>;
};

/** Reconocedor del catálogo de rastreadores; se inyecta para poder probar el clasificador con catálogos sintéticos. */
export type NonExemptCookieRecognizer = Pick<PrivacyTrackerCatalog, "classifyTrackerCookie">;

const DEFAULT_RECOGNIZER: NonExemptCookieRecognizer = { classifyTrackerCookie };

export function countNonExemptCookies(
  cookies: readonly NonExemptCookieObservation[],
  siteHostname: string,
  recognizer: NonExemptCookieRecognizer = DEFAULT_RECOGNIZER,
): NonExemptCookieCount {
  const byCategory = emptyCategoryCounts();
  let total = 0;
  for (const cookie of cookies) {
    const classification = recognizer.classifyTrackerCookie(cookie.name, cookie.domain, siteHostname);
    if (!classification.recognized) continue;
    const category = nonExemptCategoryOf(classification.category);
    if (category === null) continue;
    byCategory[category] += 1;
    total += 1;
  }
  return Object.freeze({ total, byCategory: Object.freeze(byCategory) });
}

function emptyCategoryCounts(): Record<NonExemptCookieCategory, number> {
  const counts = {} as Record<NonExemptCookieCategory, number>;
  for (const category of NON_EXEMPT_COOKIE_CATEGORIES) counts[category] = 0;
  return counts;
}
