import { PRIVACY_TRACKER_SEED_V1_DOMAINS } from "./privacy-tracker-seed-v1-data.js";
import { findDomainSuffixMatch, normalizeTrackerHostname } from "./privacy-tracker-host-match.js";

/**
 * Semilla de rastreadores v1: lista de dominios de seguimiento importada de The Block List Project
 * (ver doc/public-audit-v2-tracker-catalog.md). Reconocer un host NO prueba qué datos se enviaron.
 */

export interface PrivacyTrackerHostMatch {
  readonly matched: boolean;
  readonly matchedDomain: string | null;
}

export interface PrivacyTrackerSeed {
  readonly version: "privacy-tracker-seed-v1";
  /** Nunca lanza: entradas no string o no válidas devuelven `matched: false`. */
  matchHost(hostname: string): PrivacyTrackerHostMatch;
}

const NO_MATCH: PrivacyTrackerHostMatch = Object.freeze({ matched: false, matchedDomain: null });

/** Parsea el texto de la semilla: un dominio por línea, descartando líneas vacías. */
export function parseSeedDomains(text: string): Set<string> {
  const domains = new Set<string>();
  for (const line of text.split("\n")) {
    const domain = normalizeTrackerHostname(line);
    if (domain !== null) domains.add(domain);
  }
  return domains;
}

// El conjunto se construye una única vez al cargar el módulo y se comparte entre instancias.
const SEED_V1_DOMAINS: ReadonlySet<string> = parseSeedDomains(PRIVACY_TRACKER_SEED_V1_DOMAINS);

export function createPrivacyTrackerSeed(domains: ReadonlySet<string>): PrivacyTrackerSeed {
  return {
    version: "privacy-tracker-seed-v1",
    matchHost(hostname: string): PrivacyTrackerHostMatch {
      const normalized = normalizeTrackerHostname(hostname);
      if (normalized === null) return NO_MATCH;
      const matchedDomain = findDomainSuffixMatch(normalized, domains);
      return matchedDomain === null ? NO_MATCH : { matched: true, matchedDomain };
    },
  };
}

export function createPrivacyTrackerSeedV1(): PrivacyTrackerSeed {
  return createPrivacyTrackerSeed(SEED_V1_DOMAINS);
}
