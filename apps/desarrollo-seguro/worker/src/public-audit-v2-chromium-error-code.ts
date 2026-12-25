/**
 * Traduce un error lanzado por Chromium (Playwright) a un código cerrado de ejecución (spec
 * `public-audit-v2-consent-not-applicable.md`, sección 22.5). Un error que no encaja devuelve `null` y el llamador conserva
 * `runtime_failed`. No copia el mensaje: el texto del navegador puede llevar URLs o valores de la página.
 */
import type { PublicAuditV2BrowserRunFailureCode } from "./public-audit-v2-browser-run-contract.js";

export function chromiumFailureCodeOf(error: unknown): PublicAuditV2BrowserRunFailureCode | null {
  if (!(error instanceof Error)) return null;
  if (error.name === "TimeoutError") return "chromium_timeout";
  if (error.name === "TargetClosedError" || /has been closed|Page crashed|Target crashed/u.test(error.message)) {
    return "chromium_target_closed";
  }
  if (/net::ERR_NETWORK_CHANGED/u.test(error.message)) return "chromium_network_changed";
  if (/net::ERR_[A-Z_]+/u.test(error.message)) return "chromium_network_error";
  return null;
}
