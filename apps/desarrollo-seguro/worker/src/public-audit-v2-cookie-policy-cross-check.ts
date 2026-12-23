/**
 * Cruce de la política de cookies del sitio con las cookies observadas antes de elegir (CP4).
 *
 * Módulo puro: recibe la lectura de la política (CP1, solo nombres y categorías) y las observaciones de la primera
 * carga limpia (R11). No hace red, no interactúa con la página y no recibe ni devuelve texto de la política.
 * El catálogo se inyecta para poder probar con catálogos sintéticos.
 */
import { classifyTrackerCookie, type PrivacyTrackerCatalog } from "./privacy-tracker-catalog.js";
import type { PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import type { CookiePolicyReading } from "./public-audit-v2-cookie-policy-reader.js";
import { crossCheckCookie } from "./public-audit-v2-cookie-policy-cross-check-rules.js";
import type {
  CatalogCookieMatch,
  CookiePolicyCrossCheck,
  PreChoiceCookieObservation,
} from "./public-audit-v2-cookie-policy-cross-check-types.js";

export type CookiePolicyCrossCheckInput = {
  readonly policy: CookiePolicyReading;
  readonly observedCookies: readonly PreChoiceCookieObservation[];
  readonly siteHostname: string;
};

/** Reconocedor del catálogo de rastreadores; se inyecta para probar con catálogos sintéticos. */
export type CookiePolicyCrossCheckRecognizer = Pick<PrivacyTrackerCatalog, "classifyTrackerCookie">;

const DEFAULT_RECOGNIZER: CookiePolicyCrossCheckRecognizer = { classifyTrackerCookie };

export function crossCheckCookiePolicy(
  input: CookiePolicyCrossCheckInput,
  recognizer: CookiePolicyCrossCheckRecognizer = DEFAULT_RECOGNIZER,
): CookiePolicyCrossCheck {
  const declarationsByName = indexDeclarationsByName(input.policy);
  const cookies = input.observedCookies.map((observation) => {
    const classification = recognizer.classifyTrackerCookie(observation.name, observation.domain, input.siteHostname);
    // Una cookie técnica exenta (p. ej. didomi_token) no es un rastreador: no se cruza con la política (dictamen 20).
    const match: CatalogCookieMatch | null =
      classification.recognized && classification.category !== "technical"
        ? { providerId: classification.providerId, category: classification.category, basis: classification.basis }
        : null;
    const declaredCategories =
      declarationsByName === null ? null : (declarationsByName.get(observation.name) ?? []);
    return crossCheckCookie(observation.name, match, declaredCategories);
  });
  return Object.freeze({ policyRead: declarationsByName !== null, cookies: Object.freeze(cookies) });
}

/**
 * Categorías declaradas por nombre exacto (R2). Devuelve `null` si la política no se leyó.
 * El orden de categorías conserva el de aparición en la política.
 */
function indexDeclarationsByName(policy: CookiePolicyReading): Map<string, PolicyCookieCategory[]> | null {
  if (policy.status !== "read") {
    return null;
  }
  const index = new Map<string, PolicyCookieCategory[]>();
  for (const declaration of policy.declarations) {
    const categories = index.get(declaration.name) ?? [];
    if (!categories.includes(declaration.category)) {
      categories.push(declaration.category);
    }
    index.set(declaration.name, categories);
  }
  return index;
}
