import { PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-curated-v1.js";
import { createPrivacyTrackerSeedV1, type PrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import {
  findDomainSuffixMatch,
  hostBelongsToDomain,
  normalizeCookieDomain,
  normalizeTrackerHostname,
} from "./privacy-tracker-host-match.js";
import type {
  PrivacyTrackerCookieClassification,
  PrivacyTrackerCuratedEntry,
  PrivacyTrackerHostClassification,
  PrivacyTrackerPageContext,
} from "./privacy-tracker-catalog-types.js";

export type {
  PrivacyTrackerCategory,
  PrivacyTrackerClassificationCategory,
  PrivacyTrackerCookieClassification,
  PrivacyTrackerCuratedEntry,
  PrivacyTrackerHostClassification,
  PrivacyTrackerPageContext,
  PrivacyPageSignal,
} from "./privacy-tracker-catalog-types.js";
export { PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-curated-v1.js";

/** Reconocedor de cookies que consumen las etapas de medición: solo la clasificación de cookies del catálogo. */
export type TrackerCookieRecognizer = Pick<PrivacyTrackerCatalog, "classifyTrackerCookie">;

export interface PrivacyTrackerCatalog {
  /** Clasifica un hostname: primero la curación propia, después la semilla. Nunca lanza. */
  classifyTrackerHost(hostname: unknown): PrivacyTrackerHostClassification;
  /**
   * Reconoce una cookie solo si su nombre coincide con un patrón curado y:
   * - su dominio pertenece a los hostnames del proveedor, o
   * - el nombre es de primera parte, el dominio de la cookie es el del sitio (o un ancestro con 2+ etiquetas)
   *   y se indica `siteHostname`.
   * Una entrada con `requiresPageSignal` solo se evalúa si `pageContext` contiene esa señal.
   */
  classifyTrackerCookie(
    cookieName: unknown,
    cookieDomain: unknown,
    siteHostname?: unknown,
    pageContext?: PrivacyTrackerPageContext,
  ): PrivacyTrackerCookieClassification;
}

const NOT_RECOGNIZED_HOST: PrivacyTrackerHostClassification = Object.freeze({
  recognized: false,
  origin: null,
  providerId: null,
  provider: null,
  category: null,
  matchedDomain: null,
});

const NOT_RECOGNIZED_COOKIE: PrivacyTrackerCookieClassification = Object.freeze({
  recognized: false,
  providerId: null,
  provider: null,
  category: null,
  basis: null,
});

/** Coincidencia de nombre de cookie: exacta, o prefijo si el patrón termina en `*`. Distingue mayúsculas. */
export function cookieNameMatchesPattern(name: string, pattern: string): boolean {
  if (pattern.endsWith("*")) return name.startsWith(pattern.slice(0, -1));
  return name === pattern;
}

function cookieNameMatchesAny(name: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => cookieNameMatchesPattern(name, pattern));
}

function indexCuratedHostnames(curated: readonly PrivacyTrackerCuratedEntry[]): Map<string, PrivacyTrackerCuratedEntry> {
  const index = new Map<string, PrivacyTrackerCuratedEntry>();
  for (const entry of curated) {
    for (const hostname of entry.hostnames) {
      const normalized = normalizeTrackerHostname(hostname);
      // Si dos proveedores declaran el mismo host, prevalece el primero en orden de curación.
      if (normalized !== null && !index.has(normalized)) index.set(normalized, entry);
    }
  }
  return index;
}

function isFirstPartyCookieDomain(siteHostname: string, cookieDomain: string): boolean {
  if (cookieDomain === siteHostname) return true;
  return cookieDomain.includes(".") && hostBelongsToDomain(siteHostname, cookieDomain);
}

export function createPrivacyTrackerCatalog(
  curated: readonly PrivacyTrackerCuratedEntry[],
  seed: PrivacyTrackerSeed,
): PrivacyTrackerCatalog {
  const curatedIndex = indexCuratedHostnames(curated);
  const curatedDomains: ReadonlySet<string> = new Set(curatedIndex.keys());

  return {
    classifyTrackerHost(hostname: unknown): PrivacyTrackerHostClassification {
      const normalized = normalizeTrackerHostname(hostname);
      if (normalized === null) return NOT_RECOGNIZED_HOST;

      const curatedDomain = findDomainSuffixMatch(normalized, curatedDomains);
      if (curatedDomain !== null) {
        const entry = curatedIndex.get(curatedDomain);
        if (entry !== undefined) {
          return {
            recognized: true,
            origin: "curated",
            providerId: entry.providerId,
            provider: entry.provider,
            category: entry.category,
            matchedDomain: curatedDomain,
          };
        }
      }

      const seedMatch = seed.matchHost(normalized);
      if (seedMatch.matched && seedMatch.matchedDomain !== null) {
        return {
          recognized: true,
          origin: "seed",
          providerId: null,
          provider: null,
          category: "unclassified_tracker",
          matchedDomain: seedMatch.matchedDomain,
        };
      }
      return NOT_RECOGNIZED_HOST;
    },

    classifyTrackerCookie(
      cookieName: unknown,
      cookieDomain: unknown,
      siteHostname?: unknown,
      pageContext?: PrivacyTrackerPageContext,
    ): PrivacyTrackerCookieClassification {
      if (typeof cookieName !== "string" || cookieName.length === 0) return NOT_RECOGNIZED_COOKIE;
      const domain = normalizeCookieDomain(cookieDomain);
      if (domain === null) return NOT_RECOGNIZED_COOKIE;
      const site = siteHostname === undefined ? null : normalizeTrackerHostname(siteHostname);

      for (const entry of curated) {
        if (!cookieNameMatchesAny(cookieName, entry.cookieNames)) continue;
        if (entry.requiresPageSignal !== undefined && !pageContext?.signals.includes(entry.requiresPageSignal)) continue;

        const belongsToProvider = entry.hostnames.some((hostname) => {
          const normalized = normalizeTrackerHostname(hostname);
          return normalized !== null && hostBelongsToDomain(domain, normalized);
        });
        if (belongsToProvider) {
          return { recognized: true, providerId: entry.providerId, provider: entry.provider, category: entry.category, basis: "provider_domain" };
        }

        if (
          site !== null &&
          cookieNameMatchesAny(cookieName, entry.firstPartyNames) &&
          isFirstPartyCookieDomain(site, domain)
        ) {
          return { recognized: true, providerId: entry.providerId, provider: entry.provider, category: entry.category, basis: "first_party_site" };
        }
      }
      return NOT_RECOGNIZED_COOKIE;
    },
  };
}

const DEFAULT_CATALOG = createPrivacyTrackerCatalog(PRIVACY_TRACKER_CURATED_V1, createPrivacyTrackerSeedV1());

export const classifyTrackerHost = (hostname: unknown): PrivacyTrackerHostClassification =>
  DEFAULT_CATALOG.classifyTrackerHost(hostname);

export const classifyTrackerCookie = (
  cookieName: unknown,
  cookieDomain: unknown,
  siteHostname?: unknown,
  pageContext?: PrivacyTrackerPageContext,
): PrivacyTrackerCookieClassification => DEFAULT_CATALOG.classifyTrackerCookie(cookieName, cookieDomain, siteHostname, pageContext);

/**
 * Reconocedor integrado (catálogo por defecto). Solo lo usan los llamadores que no reciben un catálogo inyectado
 * (lectura de notice y accesorios de prueba). La etapa de consentimiento recibe el suyo del procesador.
 */
export const INTEGRATED_TRACKER_COOKIE_RECOGNIZER: TrackerCookieRecognizer = { classifyTrackerCookie };
