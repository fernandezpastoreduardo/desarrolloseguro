/**
 * Captura de nombres de parámetros de identificador de rastreadores (sin valores).
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-tracker-capture-wiring.md
 *
 * Solo registra qué parámetros de la lista blanca tienen valor no vacío. Nunca guarda valores.
 * Nunca lanza.
 */

/** Lista blanca de parámetros que las reglas de rastreadores necesitan. Sensible a mayúsculas. */
export const TRACKER_QUERY_PARAM_NAMES = ["mid", "aid", "vid", "Red3"] as const;

export type TrackerQueryParamName = (typeof TRACKER_QUERY_PARAM_NAMES)[number];

/** Flag de captura: apagado por defecto. Activarlo exige decisión explícita del desarrollador. */
export const TRACKER_CAPTURE_ENABLED_BY_DEFAULT = false;

export function isTrackerQueryParamName(value: unknown): value is TrackerQueryParamName {
  return typeof value === "string" && (TRACKER_QUERY_PARAM_NAMES as readonly string[]).includes(value);
}

/** Devuelve, en el orden de la lista blanca, los nombres presentes con valor no vacío. Nunca lanza. */
export function presentTrackerQueryParams(rawUrl: string): TrackerQueryParamName[] {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return [];
    return TRACKER_QUERY_PARAM_NAMES.filter((name) => {
      const value = url.searchParams.get(name);
      return value !== null && value.trim().length > 0;
    });
  } catch {
    return [];
  }
}
