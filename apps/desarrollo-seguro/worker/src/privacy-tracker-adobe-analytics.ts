/**
 * Regla de reconocimiento `adobe-analytics` (Adobe Analytics), dictamen n.º 22 sección 4 y dictamen n.º 23 sección D.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-adobe-analytics.md
 *
 * Es una regla de petición (host, prefijo de ruta e identificador con valor), no una entrada de curación por host.
 * No presume exención, no penaliza ni publica duraciones; solo clasifica una URL ya observada. Nunca lanza.
 */

const ADOBE_HOSTS = ["2o7.net", "data.adobedc.net"] as const;
const PATH_PREFIX = "/b/ss/";
const IDENTIFIER_PARAMS = [
  { name: "mid", type: "ecid" },
  { name: "aid", type: "legacy_visitor" },
  { name: "vid", type: "implementation_visitor" },
] as const;

export type AdobeAnalyticsIdentifierType = "ecid" | "legacy_visitor" | "implementation_visitor";

/** Literales aprobados por el dictamen n.º 23 (sección D). Describen el hecho; no afirman infracción. */
export const ADOBE_ANALYTICS_FINDING_TEXTS: Readonly<Record<"mid" | "aid" | "vid", string>> = {
  mid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador ECID (`mid`), utilizado por Adobe para asociar mediciones a un visitante.",
  aid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador heredado de visitante (`aid`).",
  vid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante proporcionado por la implementación (`vid`).",
};

export type AdobeAnalyticsClassification =
  /** Host de Adobe, ruta `/b/ss/<algo>` e identificador con valor. */
  | {
      readonly status: "confirmed";
      readonly providerId: "adobe-analytics";
      readonly category: "analytics";
      readonly identifierTypes: readonly AdobeAnalyticsIdentifierType[];
      readonly consentExemption: "not_presumed";
      readonly findingTexts: readonly string[];
    }
  /** Host de Adobe con ruta exactamente `/b/ss/` e identificador: indicio, no confirmado. */
  | {
      readonly status: "indication_not_confirmed";
      readonly providerId: "adobe-analytics";
      readonly category: "analytics";
    }
  /** Dominio propio con ruta `/b/ss/` e identificador: tecnología asociada no confirmada (sin acreditar Adobe). */
  | {
      readonly status: "technology_not_confirmed";
      readonly providerId: "adobe-analytics";
      readonly category: "analytics";
    };

/** Devuelve la clasificación de una URL de petición, o `null` si no cumple ninguna regla. Nunca lanza. */
export function classifyAdobeAnalyticsRequest(input: unknown): AdobeAnalyticsClassification | null {
  const url = parseRequestUrl(input);
  if (url === null) return null;
  const identifiers = presentIdentifiers(url);
  if (identifiers.length === 0) return null;

  if (!isAdobeHost(url.hostname)) {
    return url.pathname.startsWith(PATH_PREFIX)
      ? { status: "technology_not_confirmed", providerId: "adobe-analytics", category: "analytics" }
      : null;
  }
  if (url.pathname === PATH_PREFIX) {
    return { status: "indication_not_confirmed", providerId: "adobe-analytics", category: "analytics" };
  }
  if (!url.pathname.startsWith(PATH_PREFIX) || url.pathname.length <= PATH_PREFIX.length) return null;
  return {
    status: "confirmed",
    providerId: "adobe-analytics",
    category: "analytics",
    identifierTypes: identifiers.map((identifier) => identifier.type),
    consentExemption: "not_presumed",
    findingTexts: identifiers.map((identifier) => ADOBE_ANALYTICS_FINDING_TEXTS[identifier.name]),
  };
}

/** Un host es de Adobe si es exactamente el dominio o un subdominio válido (límite de etiqueta). */
function isAdobeHost(hostname: string): boolean {
  return ADOBE_HOSTS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`));
}

function presentIdentifiers(url: URL): { name: "mid" | "aid" | "vid"; type: AdobeAnalyticsIdentifierType }[] {
  return IDENTIFIER_PARAMS.filter((param) => hasNonEmptyParam(url, param.name));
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
