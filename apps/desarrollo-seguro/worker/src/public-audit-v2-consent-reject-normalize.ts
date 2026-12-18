const COMBINING_MARKS = /\p{M}+/gu;
const PUNCTUATION_CHARACTER = /^\p{P}$/u;

/** Devuelve el índice donde empieza el último carácter (code point) de `value.slice(0, end)`. */
function lastCharacterStart(value: string, end: number): number {
  const low = value.charCodeAt(end - 1);
  if (end >= 2 && low >= 0xdc00 && low <= 0xdfff) {
    const high = value.charCodeAt(end - 2);
    if (high >= 0xd800 && high <= 0xdbff) return end - 2;
  }
  return end - 1;
}

/** Recorta la puntuación final carácter a carácter; coste lineal, sin backtracking. */
function trimFinalPunctuation(value: string): string {
  let end = value.length;
  while (end > 0) {
    const start = lastCharacterStart(value, end);
    if (!PUNCTUATION_CHARACTER.test(value.slice(start, end))) break;
    end = start;
  }
  return value.slice(0, end);
}

/** Forma comparable de un nombre accesible: minúsculas, sin acentos, espacios colapsados y sin puntuación final. */
export function normalizePublicAuditV2ControlName(value: string): string {
  return trimFinalPunctuation(
    value
      .normalize("NFD")
      .replace(COMBINING_MARKS, "")
      .toLowerCase()
      .replace(/\s+/gu, " ")
      .trim(),
  ).trim();
}
