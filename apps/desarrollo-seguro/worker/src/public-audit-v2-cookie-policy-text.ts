/**
 * Normalización de textos de la política de cookies (CP1, R2 y R4 de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-cookie-policy-evidence.md).
 */

const DIACRITIC_MARKS = /\p{M}/gu;
const WHITESPACE_RUNS = /\s+/gu;

/** Token de nombre de cookie según RFC 6265: ASCII imprimible sin separadores. */
const COOKIE_NAME_TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u;
const MAX_COOKIE_NAME_LENGTH = 256;

/** Colapsa espacios y recorta los extremos. */
export function collapseWhitespace(value: string): string {
  return value.replace(WHITESPACE_RUNS, " ").trim();
}

/**
 * Forma de comparación de etiquetas (encabezados y celdas de categoría): sin diacríticos,
 * en minúsculas y con espacios colapsados. No introduce sinónimos.
 */
export function normalizeLabel(value: string): string {
  return collapseWhitespace(value.normalize("NFD").replace(DIACRITIC_MARKS, "").toLowerCase());
}

/** Indica si un texto tiene forma de nombre de cookie. La comparación posterior es exacta (R2). */
export function isCookieNameToken(value: string): boolean {
  return value.length <= MAX_COOKIE_NAME_LENGTH && COOKIE_NAME_TOKEN.test(value);
}
