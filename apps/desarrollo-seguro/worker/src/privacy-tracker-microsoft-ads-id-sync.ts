/**
 * Regla de reconocimiento `microsoft-ads` (Microsoft Advertising ID Sync), dictamen n.º 22, sección 2.
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-microsoft-ads-id-sync.md
 *
 * Es una regla de petición (host exacto, ruta exacta y parámetros), no una entrada de curación por host: reconocer
 * `bing.com` no basta. No penaliza ni publica duraciones; solo clasifica una URL ya observada. Nunca lanza.
 */

const HOST = "c.bing.com";
const PATH = "/c.gif";
const IDENTIFIER_PARAM = "vid";
const CORROBORATION_PARAM = "Red3";

export type MicrosoftAdsIdSyncClassification = {
  readonly providerId: "microsoft-ads";
  readonly category: "advertising";
  /** `high`: vid y Red3 no vacíos. `candidate`: solo vid no vacío. */
  readonly confidence: "high" | "candidate";
};

/** Literal de hallazgo jurídico del dictamen n.º 22 (sección 2). Sin valor del identificador ni URL completa. */
export const MICROSOFT_ADS_ID_SYNC_FINDING_TEXT =
  "Durante el análisis se observó una petición a un servicio de Microsoft Advertising que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial del proveedor, este mecanismo se utiliza para la sincronización de identificadores, la creación de audiencias y el remarketing.";

/** Devuelve la clasificación de una URL de petición, o `null` si no es `c.bing.com/c.gif` con `vid` no vacío. */
export function classifyMicrosoftAdsIdSyncRequest(input: unknown): MicrosoftAdsIdSyncClassification | null {
  const url = parseRequestUrl(input);
  if (url === null) return null;
  if (url.hostname !== HOST || url.pathname !== PATH) return null;
  if (!hasNonEmptyParam(url, IDENTIFIER_PARAM)) return null;
  return {
    providerId: "microsoft-ads",
    category: "advertising",
    confidence: hasNonEmptyParam(url, CORROBORATION_PARAM) ? "high" : "candidate",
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
