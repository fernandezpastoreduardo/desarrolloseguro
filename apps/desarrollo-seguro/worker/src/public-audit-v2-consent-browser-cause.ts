/**
 * Causa pública de la etapa de consentimiento cuando una carga del navegador no se observó (spec
 * `public-audit-v2-observation-causes.md`, sección 3). Reduce los códigos internos cerrados del diagnóstico a una
 * categoría segura; nunca contiene mensajes, URLs ni valores. Sin códigos de navegador devuelve `null`.
 */
export const CONSENT_BROWSER_CAUSES_V2 = [
  "consent_browser_navigation_blocked",
  "consent_browser_timeout",
  "consent_browser_network_failed",
  "consent_browser_other_failure",
] as const;

export type ConsentBrowserCauseV2 = (typeof CONSENT_BROWSER_CAUSES_V2)[number];

/** Precedencia fija: la primera categoría con algún código presente es la causa pública. */
const CATEGORY_MEMBERS: ReadonlyArray<readonly [ConsentBrowserCauseV2, ReadonlySet<string>]> = [
  ["consent_browser_navigation_blocked", new Set(["navigation_blocked"])],
  ["consent_browser_timeout", new Set([
    "setup_timeout", "navigation_timeout", "navigation_timeout_without_headers", "navigation_deadline_exceeded",
  ])],
  ["consent_browser_network_failed", new Set([
    "navigation_dns_failed", "navigation_proxy_failed", "navigation_connection_failed", "navigation_no_response",
    "navigation_document_network_changed",
  ])],
  ["consent_browser_other_failure", new Set([
    "navigation_failed", "navigation_other_error", "navigation_network_changed", "navigation_download", "browser_launch_failed", "invalid_target", "invalid_proxy",
    "request_budget_exceeded", "observation_aborted", "observation_read_failed",
  ])],
];

export function consentBrowserCauseOf(codes: readonly string[]): ConsentBrowserCauseV2 | null {
  for (const [cause, members] of CATEGORY_MEMBERS) {
    if (codes.some((code) => members.has(code))) return cause;
  }
  return null;
}
