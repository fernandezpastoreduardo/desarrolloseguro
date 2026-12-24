import {
  isThirdPartyPrivacyHost,
  normalizePublicServiceProviderId,
} from "@desarrolloseguro/core";
import { identifyUnattributedProviderDestination } from "./provider-destination-identity.js";
import {
  isConfirmedMatch,
  isSafeHostname,
  matchCookie,
  matchRequestHost,
  normalizeObservationHostname,
} from "./privacy-observation-matching.js";
import type { PrivacyBrowserObservation } from "./privacy-browser-observer.js";

/** Projects observed third-party destinations into the public provider list. */
export function getObservedPublicServices(
  observation: PrivacyBrowserObservation,
): Array<{ providerId: string; domain: string }> {
  const services = new Map<string, Set<string>>();
  for (const flow of [observation.initial, observation.accept, observation.reject]) {
    for (const hostname of flow.completedHostsAfterChoice) {
      if (!isThirdPartyPrivacyHost(observation.hostname, hostname) || !isSafeHostname(hostname)) continue;
      const confirmedMatches = matchRequestHost(hostname).filter(isConfirmedMatch);
      if (confirmedMatches.length === 0) {
        const { providerId, hostname: normalizedHostname } = identifyUnattributedProviderDestination(hostname);
        const domains = services.get(providerId) ?? new Set<string>();
        domains.add(normalizedHostname);
        services.set(providerId, domains);
      }
      for (const match of confirmedMatches) {
        const providerId = normalizePublicServiceProviderId(match.provider);
        if (!providerId) continue;
        const domains = services.get(providerId) ?? new Set<string>();
        domains.add(normalizeObservationHostname(hostname));
        services.set(providerId, domains);
      }
    }
    for (const cookie of flow.cookiesAfterChoice) {
      if (!isThirdPartyPrivacyHost(observation.hostname, cookie.domain) || !isSafeHostname(cookie.domain)) continue;
      for (const match of matchCookie(cookie.name, cookie.domain, flow.completedHostsAfterChoice).filter(isConfirmedMatch)) {
        const providerId = normalizePublicServiceProviderId(match.provider);
        if (!providerId) continue;
        const domains = services.get(providerId) ?? new Set<string>();
        domains.add(normalizeObservationHostname(cookie.domain));
        services.set(providerId, domains);
      }
    }
  }
  return [...services.entries()].flatMap(([providerId, domains]) =>
    [...domains].sort((left, right) => left.localeCompare(right, "en")).slice(0, 8)
      .map((domain) => ({ providerId, domain })),
  ).slice(0, 30);
}
