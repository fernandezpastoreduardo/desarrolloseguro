/**
 * Clasificador de finalidad de un parámetro identificador (spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-cookieless-identifier-tracking.md).
 *
 * Función pura. Solo una coincidencia exacta con la tabla `IDENTIFIER_PURPOSE_RULES` es `non_exempt_tracking`; cualquier
 * otro caso (proveedor no listado, host, ruta o parámetro distintos) es `undetermined`: se mide, pero no genera un
 * identificador de finalidad no exenta ni entra en la regla candidata.
 */
import { IDENTIFIER_PURPOSE_RULES, type IdentifierPurposeRule } from "./public-audit-v2-identifier-purpose-rules-table.js";

export { IDENTIFIER_PURPOSE_RULES_VERSION } from "./public-audit-v2-identifier-purpose-rules-table.js";

export type IdentifierPurposeInput = {
  providerId: string;
  /** Hostname de la petición (se compara en minúsculas). */
  hostname: string;
  /** Ruta de la petición (sin query). */
  pathname: string;
  /** Nombre del parámetro identificador (se compara en minúsculas). */
  paramName: string;
};

export type IdentifierPurpose = "non_exempt_tracking" | "undetermined";

export function classifyIdentifierPurpose(input: IdentifierPurposeInput): IdentifierPurpose {
  const providerId = input.providerId;
  const hostname = input.hostname.toLowerCase();
  const pathname = input.pathname.toLowerCase();
  const paramName = input.paramName.toLowerCase();
  const matched = IDENTIFIER_PURPOSE_RULES.some((rule) =>
    rule.providerId === providerId
    && hostMatches(hostname, rule)
    && pathMatches(pathname, rule.pathPrefix)
    && rule.paramNames.includes(paramName),
  );
  return matched ? "non_exempt_tracking" : "undetermined";
}

/** Host exacto o subdominio por sufijo de dominio completo: `x.google-analytics.com` sí, `evilgoogle-analytics.com` no. */
function hostMatches(hostname: string, rule: IdentifierPurposeRule): boolean {
  return rule.hostnames.some((listed) => hostname === listed || hostname.endsWith(`.${listed}`));
}

/** Ruta exacta o ruta bajo el prefijo por segmentos: `/collect/x` sí, `/collection` no. */
function pathMatches(pathname: string, pathPrefix: string): boolean {
  return pathname === pathPrefix || pathname.startsWith(`${pathPrefix}/`);
}
