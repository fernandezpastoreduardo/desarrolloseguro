import { browserNetworkFailureCauseOf, type BrowserNetworkFailureCause } from "./public-audit-browser-network-failure.js";

/**
 * Causa interna cerrada de una navegación que no produjo respuesta HTTP del documento principal. Solo es diagnóstico
 * interno: nunca sale al resultado público ni contiene URLs, hosts o texto crudo del error del navegador.
 */
export const NAVIGATION_CAUSE_CODES = [
  "setup_timeout",
  "navigation_no_response",
  "navigation_timeout_without_headers",
  "navigation_deadline_exceeded",
  "navigation_dns_failed",
  "navigation_proxy_failed",
  "navigation_connection_failed",
  "navigation_network_changed",
  "navigation_local_network_down",
  "navigation_blocked",
  "navigation_download",
  "navigation_other_error",
] as const;

export type NavigationCauseCode = (typeof NAVIGATION_CAUSE_CODES)[number];

/** Cortes de nuestra red: nunca se publican como del sitio. */
export const LOCAL_NETWORK_NAVIGATION_CAUSES: ReadonlySet<string> = new Set<NavigationCauseCode>([
  "navigation_network_changed", "navigation_local_network_down",
]);

/**
 * El navegador solo conecta con nuestro proxy de egreso, así que un destino inalcanzable también es de nuestro lado.
 */
const LOCAL_NETWORK_CAUSE_CODES: Partial<Record<BrowserNetworkFailureCause, NavigationCauseCode>> = {
  network_changed: "navigation_network_changed",
  internet_disconnected: "navigation_local_network_down",
  network_suspended: "navigation_local_network_down",
  network_access_denied: "navigation_local_network_down",
  address_unreachable: "navigation_local_network_down",
};

/** Documento principal cortado tras la respuesta. Sin error `net::` no se sabe de quién es el corte. */
export function documentFailureNavigationCauseOf(cause: BrowserNetworkFailureCause | null): NavigationCauseCode {
  if (cause === null) return "navigation_other_error";
  return LOCAL_NETWORK_CAUSE_CODES[cause] ?? "navigation_connection_failed";
}

/** Patrones sobre el mensaje de Playwright, solo para clasificar: el mensaje nunca se guarda. */
const CAUSE_PATTERNS: ReadonlyArray<readonly [RegExp, NavigationCauseCode]> = [
  // La portada no es una página (p. ej. un PDF): el navegador la descarga en lugar de cargarla.
  [/Download is starting/u, "navigation_download"],
  [/ERR_NAME_NOT_RESOLVED|ERR_NAME_RESOLUTION_FAILED/u, "navigation_dns_failed"],
  [/ERR_PROXY_|ERR_TUNNEL_CONNECTION_FAILED/u, "navigation_proxy_failed"],
  [/ERR_CONNECTION_|ERR_SOCKET_NOT_CONNECTED|ERR_EMPTY_RESPONSE/u, "navigation_connection_failed"],
  [/ERR_BLOCKED_BY_CLIENT|ERR_BLOCKED_BY_RESPONSE/u, "navigation_blocked"],
];

/** Clasifica un error de navegación sin respuesta. Lo no reconocido queda como `navigation_other_error`. */
export function navigationCauseOf(error: unknown): NavigationCauseCode {
  if (error instanceof Error && error.name === "TimeoutError") return "navigation_timeout_without_headers";
  const message = error instanceof Error ? error.message : "";
  const networkCause = browserNetworkFailureCauseOf(message);
  const localCause = networkCause === null ? undefined : LOCAL_NETWORK_CAUSE_CODES[networkCause];
  if (localCause !== undefined) return localCause;
  for (const [pattern, code] of CAUSE_PATTERNS) {
    if (pattern.test(message)) return code;
  }
  return "navigation_other_error";
}
