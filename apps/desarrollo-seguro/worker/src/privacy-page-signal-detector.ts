/**
 * Detección de señales de página a partir de las peticiones de terceros de una carga (decisión del desarrollador,
 * 2026-12-23). «Didomi detectado» = petición de tipo `script`, completada, a un host `*.didomi.io`.
 *
 * Límite documentado: un SDK servido desde otro host no se detecta y, por tanto, no se excluye su cookie.
 * Función pura: no lee el navegador ni devuelve hostnames ni URLs.
 */
import type { PrivacyTrackerPageContext } from "./privacy-tracker-catalog-types.js";
import { hostBelongsToDomain, normalizeTrackerHostname } from "./privacy-tracker-host-match.js";

export type PageSignalRequest = {
  readonly hostname: string;
  readonly resourceType: string;
  readonly outcome: string;
};

const DIDOMI_SCRIPT_DOMAIN = "didomi.io";

export function detectPageContext(thirdPartyRequests: readonly PageSignalRequest[]): PrivacyTrackerPageContext {
  const didomiScript = thirdPartyRequests.some((request) => {
    if (request.resourceType !== "script" || request.outcome !== "completed") return false;
    const hostname = normalizeTrackerHostname(request.hostname);
    return hostname !== null && hostBelongsToDomain(hostname, DIDOMI_SCRIPT_DOMAIN);
  });
  return Object.freeze({ signals: Object.freeze(didomiScript ? ["didomi_script" as const] : []) });
}
