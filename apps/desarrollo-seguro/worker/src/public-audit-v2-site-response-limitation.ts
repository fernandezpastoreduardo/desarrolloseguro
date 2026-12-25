import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { LOCAL_NETWORK_NAVIGATION_CAUSES } from "./public-audit-v2-browser-navigation-cause.js";

/** Límite publicable por la respuesta del sitio (spec `public-audit-v2-site-response.md`). */
export type PublicAuditV2SiteResponseLimitation =
  | "site_without_ipv4"
  | "site_certificate_expired"
  | "site_certificate_invalid"
  | "site_redirect_loop"
  | "site_access_denied"
  | "target_rate_limit"
  | "site_server_error"
  | "site_homepage_not_html"
  | "site_response_timeout"
  | "site_connection_interrupted";

type Rule = (capture: PublicAuditBaselineCaptureInputV2, browserCodes: readonly string[]) => boolean;

const statusOf = ({ http }: PublicAuditBaselineCaptureInputV2): number => http.state === "observed" ? http.evidence.statusCode : 0;
const gapIs = ({ http, headers }: PublicAuditBaselineCaptureInputV2, ...causes: string[]): boolean =>
  [http, headers].some((source) => source.state === "unavailable" && causes.includes(source.cause));

const cutByOurNetwork = (codes: readonly string[]): boolean => codes.some((code) => LOCAL_NETWORK_NAVIGATION_CAUSES.has(code));

/** Precedencia fija: se publica una sola causa, la primera que acrediten las sondas o el navegador. */
const RULES: ReadonlyArray<readonly [PublicAuditV2SiteResponseLimitation, Rule]> = [
  ["site_without_ipv4", ({ dns }) =>
    dns.state === "observed" && dns.evidence.aRecordCount === 0 && dns.evidence.aaaaRecordCount > 0],
  ["site_certificate_expired", ({ tls }) => tls.state === "observed" && tls.evidence.certificate === "expired"],
  ["site_certificate_invalid", (capture) => (capture.tls.state === "observed" &&
    (capture.tls.evidence.certificate !== "valid" || capture.tls.evidence.hostnameMatch === "mismatch")) ||
    gapIs(capture, "headers_tls_certificate_invalid")],
  ["site_redirect_loop", (capture) => gapIs(capture, "headers_redirect_limit_exceeded")],
  ["site_access_denied", (capture) => statusOf(capture) === 401 || statusOf(capture) === 403],
  ["target_rate_limit", (capture) => statusOf(capture) === 429],
  ["site_server_error", (capture) => statusOf(capture) >= 500],
  ["site_homepage_not_html", (_capture, codes) => codes.includes("navigation_download")],
  ["site_response_timeout", (capture, codes) => !cutByOurNetwork(codes) &&
    (gapIs(capture, "capture_timeout") || codes.includes("navigation_timeout_without_headers"))],
  // Solo con la declaración del navegador: la sonda de cabeceras no distingue de qué lado fue el corte.
  ["site_connection_interrupted", (_capture, codes) =>
    !cutByOurNetwork(codes) && codes.includes("navigation_connection_failed")],
];

export function siteResponseLimitationOf(
  capture: PublicAuditBaselineCaptureInputV2,
  browserCodes: readonly string[],
): PublicAuditV2SiteResponseLimitation | undefined {
  return RULES.find(([, applies]) => applies(capture, browserCodes))?.[0];
}
