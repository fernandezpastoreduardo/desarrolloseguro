/**
 * Eliminación del userinfo de las URL presentes en fragmentos de evidencia de Luna (LV5d, `public-audit-v2-luna-vision.md`,
 * sección 8.3; dictamen #15 anexo, cuestión 7). Módulo puro, sin estado.
 *
 * Qué elimina: el componente userinfo (`usuario`, `usuario:clave` o un correo, incluido el codificado con `%40`) y su `@`,
 * en cualquier URL con esquema y `//` presente en el texto. El resto de la URL (esquema, dominio, puerto, ruta,
 * parámetros y fragmento) se conserva tal cual aparece. No se usa etiqueta (decisión del agente principal, 2026-12-22).
 *
 * Cómo lo detecta: sin expresiones regulares con cuantificadores anidados (SonarQube S8786). Se busca cada `://`; el
 * esquema es la racha de caracteres de esquema que lo precede (letras, dígitos, `+`, `.`, `-`) y debe empezar por letra.
 * El candidato se extiende hasta el primer espacio o comilla. Los signos finales de puntuación se quitan sin afectar a la
 * URL. Cada carácter se recorre una vez y la búsqueda continúa después de cada candidato, así que el tiempo es lineal.
 * Se analiza con el analizador WHATWG `URL`; solo se actúa si `username` o `password` no están vacíos. La autoridad (lo
 * que hay entre `//` y la primera `/`, `\`, `?` o `#`) se corta en su último `@`, igual que hace el analizador. Un
 * candidato que el analizador no puede leer se deja intacto.
 *
 * Límite: no integra los mensajes de error, las evidencias de red ni las cadenas de redirección; eso es cableado
 * pendiente (sección 8.1). Los correos que queden en la ruta o en parámetros los enmascara el enmascarador de correos,
 * que se ejecuta después de este módulo.
 */

export type PublicAuditLunaUserinfoRemovalV1 = {
  text: string;
  /** Número de URL a las que se eliminó userinfo. */
  removals: number;
};

export class PublicAuditLunaUserinfoErrorV1 extends Error {
  constructor(code: "invalid_text" = "invalid_text") {
    super(code);
    this.name = "PublicAuditLunaUserinfoErrorV1";
  }
}

const SCHEME_SEPARATOR = "://";

// Primer carácter que cierra la autoridad (el analizador WHATWG trata `\` como `/` en esquemas especiales).
const AUTHORITY_END_PATTERN = /[/\\?#]/;

// Caracteres que terminan un candidato, además del espacio en blanco.
const CANDIDATE_TERMINATORS = new Set(["\"", "'", "`", "<", ">", "«", "»"]);

// Signos que pueden cerrar una frase y no forman parte de una URL en el texto.
const TRAILING_PUNCTUATION = new Set([".", ",", ";", ":", "!", "?", ")", "]", "}"]);

const SCHEME_CHARACTER_PATTERN = /[A-Za-z0-9+.-]/;
const ASCII_LETTER_PATTERN = /[A-Za-z]/;
const WHITESPACE_PATTERN = /\s/;

/**
 * Elimina el userinfo de un candidato. Devuelve `null` si no hay userinfo o si el analizador no puede leer la URL.
 * Los signos finales de puntuación se conservan en la salida tal cual.
 */
export function removePublicAuditLunaUserinfoFromUrlV1(candidate: string): string | null {
  let coreEnd = candidate.length;
  while (coreEnd > 0 && TRAILING_PUNCTUATION.has(candidate[coreEnd - 1])) {
    coreEnd -= 1;
  }
  const core = candidate.slice(0, coreEnd);
  const suffix = candidate.slice(coreEnd);
  let parsed: URL;
  try {
    parsed = new URL(core);
  } catch {
    return null;
  }
  if (parsed.username === "" && parsed.password === "") {
    return null;
  }
  const schemeEnd = core.indexOf(SCHEME_SEPARATOR) + SCHEME_SEPARATOR.length;
  const afterScheme = core.slice(schemeEnd);
  const authorityEnd = afterScheme.search(AUTHORITY_END_PATTERN);
  const authority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  const lastAt = authority.lastIndexOf("@");
  if (lastAt === -1) {
    return null;
  }
  return `${core.slice(0, schemeEnd)}${afterScheme.slice(lastAt + 1)}${suffix}`;
}

/**
 * Elimina el userinfo de todas las URL del texto. Devuelve el texto y el número de URL modificadas. El resto del texto
 * no se altera.
 */
export function removePublicAuditLunaUrlUserinfoV1(text: string): PublicAuditLunaUserinfoRemovalV1 {
  if (typeof text !== "string") {
    throw new PublicAuditLunaUserinfoErrorV1("invalid_text");
  }
  let removals = 0;
  let output = "";
  let copiedUntil = 0;
  let searchFrom = 0;
  for (;;) {
    const separator = text.indexOf(SCHEME_SEPARATOR, searchFrom);
    if (separator === -1) {
      break;
    }
    const start = schemeStart(text, separator);
    if (start === -1) {
      searchFrom = separator + 1;
      continue;
    }
    const end = candidateEnd(text, separator + SCHEME_SEPARATOR.length);
    const stripped = removePublicAuditLunaUserinfoFromUrlV1(text.slice(start, end));
    if (stripped !== null) {
      output += text.slice(copiedUntil, start) + stripped;
      copiedUntil = end;
      removals += 1;
    }
    searchFrom = end;
  }
  output += text.slice(copiedUntil);
  return { text: output, removals };
}

/** Inicio del esquema que precede a `separator`, o -1 si no hay esquema válido (debe empezar por letra). */
function schemeStart(text: string, separator: number): number {
  let index = separator;
  while (index > 0 && SCHEME_CHARACTER_PATTERN.test(text[index - 1])) {
    index -= 1;
  }
  if (index === separator || !ASCII_LETTER_PATTERN.test(text[index])) {
    return -1;
  }
  return index;
}

/** Fin exclusivo del candidato que empieza en `from`: primer espacio, comilla o terminador, o fin del texto. */
function candidateEnd(text: string, from: number): number {
  let index = from;
  while (
    index < text.length &&
    !WHITESPACE_PATTERN.test(text[index]) &&
    !CANDIDATE_TERMINATORS.has(text[index])
  ) {
    index += 1;
  }
  return index;
}
