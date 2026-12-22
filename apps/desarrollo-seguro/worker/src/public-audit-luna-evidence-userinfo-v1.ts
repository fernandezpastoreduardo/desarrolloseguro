/**
 * Eliminación del userinfo de las URL presentes en fragmentos de evidencia de Luna (LV5d, `public-audit-v2-luna-vision.md`,
 * sección 8.3; dictamen #15 anexo, cuestión 7). Módulo puro, sin estado.
 *
 * Qué elimina: el componente userinfo (`usuario`, `usuario:clave` o un correo, incluido el codificado con `%40`) y su `@`,
 * en cualquier URL con esquema y `//` presente en el texto. El resto de la URL (esquema, dominio, puerto, ruta,
 * parámetros y fragmento) se conserva tal cual aparece. No se usa etiqueta (decisión del agente principal, 2026-12-22).
 *
 * Cómo lo detecta: el candidato se extrae desde `esquema://` hasta el primer espacio o comilla, sin los signos finales de
 * puntuación. Se analiza con el analizador WHATWG `URL`; solo se actúa si `username` o `password` no están vacíos. La
 * autoridad (lo que hay entre `//` y la primera `/`, `\`, `?` o `#`) se corta en su último `@`, igual que hace el
 * analizador. Un candidato que el analizador no puede leer se deja intacto.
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

// Esquema que no va pegado a letras, dígitos, `+`, `.` o `-` (así no se empieza a mitad de palabra; también evita
// retrocesos cuadráticos en textos largos). Termina en el primer espacio o comilla.
const URL_CANDIDATE_PATTERN = /(?<![A-Za-z0-9+.-])[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s"'`<>«»]+/g;

const TRAILING_PUNCTUATION_PATTERN = /[.,;:!?)\]}]+$/;

// Primer carácter que cierra la autoridad (el analizador WHATWG trata `\` como `/` en esquemas especiales).
const AUTHORITY_END_PATTERN = /[/\\?#]/;

/**
 * Elimina el userinfo de un candidato. Devuelve `null` si no hay userinfo o si el analizador no puede leer la URL.
 */
export function removePublicAuditLunaUserinfoFromUrlV1(candidate: string): string | null {
  const core = candidate.replace(TRAILING_PUNCTUATION_PATTERN, "");
  const suffix = candidate.slice(core.length);
  let parsed: URL;
  try {
    parsed = new URL(core);
  } catch {
    return null;
  }
  if (parsed.username === "" && parsed.password === "") {
    return null;
  }
  const schemeEnd = core.indexOf("://") + "://".length;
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
  const result = text.replace(URL_CANDIDATE_PATTERN, (candidate: string) => {
    const stripped = removePublicAuditLunaUserinfoFromUrlV1(candidate);
    if (stripped === null) {
      return candidate;
    }
    removals += 1;
    return stripped;
  });
  return { text: result, removals };
}
