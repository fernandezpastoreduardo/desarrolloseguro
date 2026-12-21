/**
 * Enmascarado de datos personales evidentes en fragmentos de texto de evidencias de Luna (LV5b,
 * `public-audit-v2-luna-vision.md`, sección 8.1; dictamen #13 §3.c y §3.d). Módulo puro, sin estado.
 *
 * Etiquetas:
 * - `CORREO ENMASCARADO`: correos electrónicos.
 * - `TELÉFONO ENMASCARADO`: teléfonos identificados con suficiente certeza: prefijo internacional (`+CC` o `0034`) o
 *   número español de 9 cifras que empieza por 6-9 y aparece con contexto telefónico (`tel.`, `teléfono`, `móvil`,
 *   `llamar`, `WhatsApp`, `fax`) en las 16 posiciones anteriores.
 * - `[DATO NUMÉRICO ENMASCARADO]`: número español de 9 cifras que empieza por 6-9 sin contexto telefónico. Es ambiguo
 *   (puede ser un teléfono, un identificador u otra cifra), así que no se le atribuye la naturaleza de teléfono.
 *
 * Excepciones (no se enmascaran, ni siquiera como dato numérico):
 * - Referencias normativas: 9 cifras precedidas de `art.`, `artículo`, `Ley`, `Real Decreto`, `Reglamento`, `Directiva`,
 *   `Sentencia`, `BOE`, `RD` o `LO`.
 * - Duraciones: 9 cifras seguidas de una unidad de tiempo (`días`, `meses`, `años`, `segundos`, `days`...).
 * - Identificadores técnicos de cookies: 9 cifras en la misma cláusula que `cookie`, `_ga`, `_gid`, `_fbp`, `_gcl_*`,
 *   `_pinterest`, `_tt_*` o `ttp`. Las cifras pegadas a `=`, `.`, `_` o letras ya quedan fuera por la regla de contorno.
 *
 * Criterios de contorno:
 * - Correos: `local@dominio.tld` con TLD de letras. No se enmascaran `user@host` sin punto (ni el userinfo de URLs,
 *   que va precedido de `/`), ni menciones `@usuario`.
 * - Teléfonos: con separadores opcionales (espacios, puntos o guiones) entre cifras.
 * - No se enmascara una cifra pegada a letras, dígitos, `_`, `/`, `=`, `?`, `&`, `#`, `%`, `@`, `.`, `+` o `-`
 *   (URLs, ids, hashes, UUID, marcas de tiempo, fechas e IP quedan intactos).
 *
 * Fuera de alcance: nombres propios, direcciones postales y otros datos personales sin patrón numérico o de correo no
 * se detectan en texto libre. El enmascarado no es una garantía de anonimización completa.
 *
 * Limitación conocida: un número de 9 cifras que empiece por 6-9 y aparezca suelto en texto libre se trata como dato
 * numérico ambiguo; si la evidencia depende de ese número, debe revisarse antes de usarla como fundamento.
 */

export const PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1 = "2.0.0";

export const PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1 = "CORREO ENMASCARADO";
export const PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1 = "TELÉFONO ENMASCARADO";
export const PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1 = "[DATO NUMÉRICO ENMASCARADO]";

export type PublicAuditLunaMaskedTextV1 = {
  text: string;
  maskedEmails: number;
  maskedPhones: number;
  maskedNumericData: number;
};

export class PublicAuditLunaMaskingErrorV1 extends Error {
  constructor() {
    super("invalid_text");
    this.name = "PublicAuditLunaMaskingErrorV1";
  }
}

// El userinfo de una URL (`https://usuario@host`) no es un correo: va precedido de `//` sin barra ni espacio intermedios.
const EMAIL_PATTERN =
  /(?<![\p{L}\p{N}_%+.-])(?<!\/\/[^\s/]*)[\p{L}\p{N}_%+](?:[\p{L}\p{N}._%+-]*[\p{L}\p{N}_%+])?@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?![\p{L}\p{N}_-])/giu;

const PHONE_BEFORE = String.raw`(?<![\p{L}\p{N}_\/=?&#%@.+\-])`;
const PHONE_AFTER = String.raw`(?![\p{L}\p{N}_\/=?&#%@\-]|\.[\p{L}\p{N}_\/=?&#%@\-])`;

// `+CC` (opcionalmente entre paréntesis) seguido de 7-12 cifras: 8-15 cifras en total, con separadores opcionales.
const INTERNATIONAL_PHONE_PATTERN = new RegExp(
  `${PHONE_BEFORE}\\(?\\+\\d{1,3}(?:[ .\\-()]*\\d){7,12}${PHONE_AFTER}`,
  "gu",
);

// Teléfono español con prefijo 0034: prefijo explícito, por lo que se trata como teléfono.
const PREFIXED_SPANISH_PHONE_PATTERN = new RegExp(
  `${PHONE_BEFORE}0034[ .\\-]?[6-9](?:[ .\\-]?\\d){8}${PHONE_AFTER}`,
  "gu",
);

// Nueve cifras que empiezan por 6-9, con separadores opcionales: teléfono solo con contexto, dato numérico si no.
const NINE_DIGIT_PATTERN = new RegExp(`${PHONE_BEFORE}[6-9](?:[ .\\-]?\\d){8}${PHONE_AFTER}`, "gu");

// Las palabras de contexto empiezan en límite de palabra (`(?<!\p{L})`) para no casar con «hotel» o «pelo».
const WORD_START = String.raw`(?<![\p{L}\p{N}_])`;
const PHONE_CONTEXT_BEFORE = new RegExp(
  `${WORD_START}(?:tel(?:[ée]fono|f)?|tlf|m[óo]vil|llam\\w*|whatsapp|fax)\\.?(?:\\s|:|\\b(?:al|a|es)\\b)*$`,
  "iu",
);
const NORMATIVE_CONTEXT_BEFORE = new RegExp(
  `${WORD_START}(?:art(?:[íi]culo)?\\.?|ley(?:\\s+org[áa]nica)?|real\\s+decreto|reglamento|directiva|sentencia|boe|rd|lo)\\s*(?:n[º°.o]\\s*)?$`,
  "iu",
);
const COOKIE_CONTEXT_BEFORE = new RegExp(
  `${WORD_START}(?:cookies?|_ga|_gid|_fbp|_gcl_\\w+|_pinterest|_tt_\\w+|ttp)[^.\\n]{0,30}$`,
  "iu",
);
const DURATION_CONTEXT_AFTER =
  /^\s*(?:d[íi]as?|meses|a[ñn]os|horas?|minutos?|segundos?|ms|s|days?|months?|years?|hours?|minutes?|seconds?)\b/iu;

const CONTEXT_WINDOW = 24;

/** Enmascara correos, teléfonos y datos numéricos ambiguos. Devuelve el texto y el número de sustituciones (sin contenido original). */
export function maskPublicAuditLunaPersonalDataV1(text: string): PublicAuditLunaMaskedTextV1 {
  if (typeof text !== "string") {
    throw new PublicAuditLunaMaskingErrorV1();
  }
  let maskedEmails = 0;
  let maskedPhones = 0;
  let maskedNumericData = 0;

  const withoutEmails = text.replace(EMAIL_PATTERN, () => {
    maskedEmails += 1;
    return PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1;
  });
  const withoutInternational = withoutEmails.replace(INTERNATIONAL_PHONE_PATTERN, () => {
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });
  const withoutPrefixed = withoutInternational.replace(PREFIXED_SPANISH_PHONE_PATTERN, () => {
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });
  const masked = withoutPrefixed.replace(NINE_DIGIT_PATTERN, (match: string, offset: number, whole: string) => {
    if (isExcludedNumericToken(match, offset, whole)) {
      return match;
    }
    if (PHONE_CONTEXT_BEFORE.test(whole.slice(Math.max(0, offset - CONTEXT_WINDOW), offset))) {
      maskedPhones += 1;
      return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
    }
    maskedNumericData += 1;
    return PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1;
  });

  return { text: masked, maskedEmails, maskedPhones, maskedNumericData };
}

function isExcludedNumericToken(match: string, offset: number, whole: string): boolean {
  const before = whole.slice(Math.max(0, offset - CONTEXT_WINDOW), offset);
  const after = whole.slice(offset + match.length, offset + match.length + CONTEXT_WINDOW);
  return (
    NORMATIVE_CONTEXT_BEFORE.test(before) ||
    COOKIE_CONTEXT_BEFORE.test(before) ||
    DURATION_CONTEXT_AFTER.test(after)
  );
}
