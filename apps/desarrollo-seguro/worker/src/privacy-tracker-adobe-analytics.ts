/**
 * Regla de reconocimiento `adobe-analytics` (Adobe Analytics), dictamen n.º 22, sección 4.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-adobe-analytics.md
 *
 * Es una regla de petición (host exacto, prefijo de ruta y parámetro `mid`), no una entrada de curación por host.
 * No presume exención, no penaliza ni publica duraciones; solo clasifica una URL ya observada. Nunca lanza.
 */

const HOSTS: ReadonlySet<string> = new Set(["data.adobedc.net", "2o7.net"]);
const PATH_PREFIX = "/b/ss/";
const IDENTIFIER_PARAM = "mid";

export type AdobeAnalyticsClassification = {
  readonly providerId: "adobe-analytics";
  readonly category: "analytics";
  readonly identifierType: "ecid";
  readonly consentExemption: "not_presumed";
  readonly confidence: "high";
};

/** Frase base del literal de hallazgo del dictamen n.º 22 (sección 4). Sin valor del identificador ni URL completa. */
export const ADOBE_ANALYTICS_BASE_TEXT =
  "Durante el análisis se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial de Adobe, este identificador permite asociar las mediciones de actividad a un mismo visitante.";

/** Frase que se añade cuando el identificador es `mid` (tipo ECID), según el dictamen n.º 22. */
export const ADOBE_ANALYTICS_ECID_TEXT =
  "El identificador observado corresponde al tipo Experience Cloud ID (ECID), documentado por Adobe para la identificación de visitantes.";

/** Literal completo de hallazgo para la regla `mid`. */
export const ADOBE_ANALYTICS_FINDING_TEXT = `${ADOBE_ANALYTICS_BASE_TEXT} ${ADOBE_ANALYTICS_ECID_TEXT}`;

/** Devuelve la clasificación de una URL de petición, o `null` si no cumple la regla. Nunca lanza. */
export function classifyAdobeAnalyticsRequest(input: unknown): AdobeAnalyticsClassification | null {
  const url = parseRequestUrl(input);
  if (url === null) return null;
  if (!HOSTS.has(url.hostname) || !url.pathname.startsWith(PATH_PREFIX)) return null;
  if (!hasNonEmptyParam(url, IDENTIFIER_PARAM)) return null;
  return {
    providerId: "adobe-analytics",
    category: "analytics",
    identifierType: "ecid",
    consentExemption: "not_presumed",
    confidence: "high",
  };
}

function parseRequestUrl(input: unknown): URL | null {
  if (typeof input !== "string") return null;
  try {
    const url = new URL(input);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function hasNonEmptyParam(url: URL, name: string): boolean {
  const value = url.searchParams.get(name);
  return value !== null && value.trim().length > 0;
}
