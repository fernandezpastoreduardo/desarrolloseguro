/**
 * Enmascarado de datos personales evidentes en fragmentos de texto de evidencias de Luna (LV5b y LV5c,
 * `public-audit-v2-luna-vision.md`, secciones 8.1 y 14.4; dictamen #13 §3.c y #14 §4). Módulo puro, sin estado.
 *
 * Etiquetas (constantes en `public-audit-luna-evidence-labels-v1.ts`, entre corchetes desde la versión 2.1.0):
 * - `[CORREO ENMASCARADO]`: correos electrónicos.
 * - `[TELÉFONO ENMASCARADO]`: teléfonos identificados con suficiente certeza: prefijo internacional (`+CC` o `0034`) o
 *   número español de 9 cifras que empieza por 6-9 y aparece con contexto telefónico vinculado al número (`tel.`,
 *   `teléfono`, `móvil`, `mobile`, `llamar`, `phone`, `telephone`, `WhatsApp`, `fax`).
 * - `[DATO NUMÉRICO ENMASCARADO]`: número español de 9 cifras que empieza por 6-9 sin contexto telefónico. Es ambiguo
 *   (puede ser un teléfono, un identificador u otra cifra), así que no se le atribuye la naturaleza de teléfono.
 *
 * Números técnicos necesarios: el llamante puede declarar, con `options.preserveTokens`, los valores exactos (tal como
 * aparecen en el texto) que son identificadores técnicos inequívocos necesarios para la evidencia. Esos valores no se
 * sustituyen. El enmascarador no juzga la necesidad probatoria; esa decisión corresponde al llamante.
 *
 * Excepciones (no se enmascaran, ni siquiera como dato numérico):
 * - Referencias normativas: 9 cifras precedidas de `art.`, `artículo`, `Ley`, `Real Decreto`, `Reglamento`, `Directiva`,
 *   `Sentencia`, `BOE`, `RD` o `LO`.
 * - Duraciones: 9 cifras seguidas de una unidad de tiempo (`días`, `meses`, `años`, `segundos`, `days`...).
 * - Identificadores técnicos de cookies: 9 cifras en la misma cláusula que `cookie`, `_ga`, `_gid`, `_fbp`, `_gcl_*`,
 *   `_pinterest`, `_tt_*` o `ttp`. Las cifras pegadas a `=`, `.`, `_` o letras ya quedan fuera por la regla de contorno.
 *
 * Criterios de contorno:
 * - Correos: `local@dominio.tld` con TLD de letras. No se enmascaran `user@host` sin punto, ni menciones `@usuario`.
 * - URL (LV5d, sección 8.3): antes de los correos se elimina el userinfo de toda URL (`usuario:clave@`, correos en el
 *   userinfo, correos codificados), sin etiqueta. El resto de la URL se conserva.
 * - Teléfonos: con separadores opcionales (espacios, puntos o guiones) entre cifras.
 * - No se enmascara una cifra pegada a letras, dígitos, `_`, `/`, `=`, `?`, `&`, `#`, `%`, `@`, `.`, `+` o `-`
 *   (URLs, ids, hashes, UUID, marcas de tiempo, fechas e IP quedan intactos).
 *
 * Fuera de alcance: nombres propios, direcciones postales y otros datos personales sin patrón numérico o de correo no
 * se detectan en texto libre. El enmascarado no es una garantía de anonimización completa.
 *
 * Limitación conocida: un número de 9 cifras que empiece por 6-9 y aparezca suelto en texto libre se trata como dato
 * numérico ambiguo; si la evidencia depende de ese número, debe revisarse antes de usarla como fundamento.
 *
 * DNI y NIE (LV5d, `public-audit-v2-luna-vision.md`, sección 8.3; etiquetas decididas por el abogado, dictamen n.º 15
 * §8.a, que sustituye a la decisión previa del desarrollador de 2026-12-23):
 * - `[DNI ENMASCARADO]`: DNI (8 cifras + letra) y `[NIE ENMASCARADO]`: NIE (X, Y o Z + 7 cifras + letra), solo con
 *   contexto inequívoco justo antes (`DNI`, `NIF`, `NIE`, «documento nacional de identidad», «número de identidad de
 *   extranjero», «documento»). La letra de control no es condición. Los separadores entre grupos de dígitos son de un
 *   único tipo; el separador antes de la letra puede ser cualquiera de los tres. El NIF de empresa queda fuera de alcance.
 */

import {
  PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1,
} from "./public-audit-luna-evidence-labels-v1.js";
import { removePublicAuditLunaUrlUserinfoV1 } from "./public-audit-luna-evidence-userinfo-v1.js";

/**
 * Versión 2.3.1: DNI y NIE con etiquetas propias `[DNI ENMASCARADO]` y `[NIE ENMASCARADO]` (dictamen n.º 15 §8.a).
 * Versión 2.3.0: DNI y NIE con contexto (LV5d). Versión 2.2.0: userinfo de URL eliminado antes del enmascarado de
 * correos (LV5d). Versión 2.1.0: etiquetas entre corchetes (dictamen #14 §4.a) y contexto telefónico en inglés (LV5c).
 */
export const PUBLIC_AUDIT_LUNA_MASKER_VERSION_V1 = "2.3.1";

export type PublicAuditLunaMaskedTextV1 = {
  text: string;
  /** URL a las que se eliminó userinfo (LV5d). */
  urlUserinfoRemovals: number;
  maskedEmails: number;
  maskedPhones: number;
  maskedNumericData: number;
  /** DNI y NIE enmascarados con contexto (LV5d): suma de `maskedDnis` y `maskedNies`. */
  maskedPersonalIdentifiers: number;
  /** DNI enmascarados con contexto, etiqueta `[DNI ENMASCARADO]`. */
  maskedDnis: number;
  /** NIE enmascarados con contexto, etiqueta `[NIE ENMASCARADO]`. */
  maskedNies: number;
};

export type PublicAuditLunaMaskingOptionsV1 = {
  /** Valores exactos, tal como aparecen en el texto, que son números técnicos necesarios para la evidencia. */
  preserveTokens?: readonly string[];
};

export class PublicAuditLunaMaskingErrorV1 extends Error {
  constructor(code: "invalid_text" | "invalid_options" = "invalid_text") {
    super(code);
    this.name = "PublicAuditLunaMaskingErrorV1";
  }
}

// El userinfo de las URL se elimina antes (módulo `public-audit-luna-evidence-userinfo-v1.ts`), así que aquí todo
// correo que aparezca, también en la ruta o en parámetros, se enmascara.
const EMAIL_PATTERN =
  /(?<![\p{L}\p{N}_%+.-])[\p{L}\p{N}_%+][\p{L}\p{N}._%+-]*(?<=[\p{L}\p{N}_%+])@(?:(?=[\p{L}\p{N}])[\p{L}\p{N}-]*(?<![-])\.)+\p{L}{2,}(?![\p{L}\p{N}_-])/giu;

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
  `${WORD_START}(?:tel(?:[ée]fono|f|ephone)?|tlf|m[óo]vil|mobile|phone|llam\\w*|whatsapp|fax)\\.?(?:\\s|:|\\b(?:al|a|es)\\b)*$`,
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

// DNI (8 cifras + letra) o NIE (X/Y/Z + 7 cifras + letra). Separadores opcionales entre cifras y antes de la letra; el
// prefijo del NIE no admite separador. La letra de control no se valida: no es condición (LV5d, sección 8.3).
const PERSONAL_IDENTIFIER_PATTERN = new RegExp(
  `${PHONE_BEFORE}(?:[XYZ]\\d(?:[ .\\-]?\\d){6}|\\d(?:[ .\\-]?\\d){7})[ .\\-]?[A-Z]${PHONE_AFTER}`,
  "giu",
);
// Mismas ventana y frontera de palabra que el contexto telefónico. «documento» aplica a ambos formatos.
const DNI_CONTEXT_BEFORE = new RegExp(
  `${WORD_START}(?:dni|nif|documento(?:\\s+nacional\\s+de\\s+identidad)?)\\.?(?:\\s|:|\\b(?:al|a|es)\\b)*$`,
  "iu",
);
const NIE_CONTEXT_BEFORE = new RegExp(
  `${WORD_START}(?:nie|n[úu]mero\\s+de\\s+identidad\\s+de\\s+extranjero|documento)\\.?(?:\\s|:|\\b(?:al|a|es)\\b)*$`,
  "iu",
);

const CONTEXT_WINDOW = 24;
// Las frases de contexto de DNI y NIE superan los 24 caracteres («número de identidad de extranjero», 33): la ventana
// de los identificadores es la del contexto telefónico más 40 caracteres para que la frase quepa. Pendiente de confirmar.
const IDENTIFIER_CONTEXT_WINDOW = CONTEXT_WINDOW + 40;

/**
 * Enmascara correos, teléfonos y datos numéricos ambiguos. Devuelve el texto y el número de sustituciones (sin contenido
 * original). Los valores de `options.preserveTokens` se conservan tal cual aparecen en el texto.
 */
export function maskPublicAuditLunaPersonalDataV1(
  text: string,
  options: PublicAuditLunaMaskingOptionsV1 = {},
): PublicAuditLunaMaskedTextV1 {
  if (typeof text !== "string") {
    throw new PublicAuditLunaMaskingErrorV1("invalid_text");
  }
  const preserved = normalizePreservedTokens(options.preserveTokens);
  let maskedEmails = 0;
  let maskedPhones = 0;
  let maskedNumericData = 0;
  let maskedDnis = 0;
  let maskedNies = 0;

  const userinfo = removePublicAuditLunaUrlUserinfoV1(text);
  const withoutEmails = userinfo.text.replace(EMAIL_PATTERN, () => {
    maskedEmails += 1;
    return PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1;
  });
  const withoutIdentifiers = withoutEmails.replace(
    PERSONAL_IDENTIFIER_PATTERN,
    (match: string, offset: number, whole: string) => {
      if (preserved.has(match) || !isContextualPersonalIdentifier(match, offset, whole)) {
        return match;
      }
      if (/^[XYZ]/i.test(match)) {
        maskedNies += 1;
        return PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1;
      }
      maskedDnis += 1;
      return PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1;
    },
  );
  const withoutInternational = withoutIdentifiers.replace(INTERNATIONAL_PHONE_PATTERN, (match: string) => {
    if (preserved.has(match)) {
      return match;
    }
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });
  const withoutPrefixed = withoutInternational.replace(PREFIXED_SPANISH_PHONE_PATTERN, (match: string) => {
    if (preserved.has(match)) {
      return match;
    }
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });
  const masked = withoutPrefixed.replace(NINE_DIGIT_PATTERN, (match: string, offset: number, whole: string) => {
    if (preserved.has(match) || isExcludedNumericToken(match, offset, whole)) {
      return match;
    }
    if (PHONE_CONTEXT_BEFORE.test(whole.slice(Math.max(0, offset - CONTEXT_WINDOW), offset))) {
      maskedPhones += 1;
      return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
    }
    maskedNumericData += 1;
    return PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1;
  });

  return {
    text: masked,
    urlUserinfoRemovals: userinfo.removals,
    maskedEmails,
    maskedPhones,
    maskedNumericData,
    maskedPersonalIdentifiers: maskedDnis + maskedNies,
    maskedDnis,
    maskedNies,
  };
}

function normalizePreservedTokens(tokens: readonly string[] | undefined): ReadonlySet<string> {
  if (tokens === undefined) {
    return new Set();
  }
  if (!Array.isArray(tokens) || tokens.some((token) => typeof token !== "string" || token.length === 0)) {
    throw new PublicAuditLunaMaskingErrorV1("invalid_options");
  }
  return new Set(tokens);
}

/**
 * DNI o NIE con contexto inequívoco justo antes (LV5d). El formato del contexto debe coincidir: DNI/NIF y «documento
 * nacional de identidad» con 8 cifras; NIE y «número de identidad de extranjero» con X/Y/Z. «documento» vale para ambos.
 * Los separadores entre grupos de dígitos (no el de la letra) deben ser de un único tipo.
 */
function isContextualPersonalIdentifier(match: string, offset: number, whole: string): boolean {
  const groups = match.slice(0, -1).replace(/[ .-]$/, "").replace(/^[XYZ]/i, "");
  const groupSeparators = new Set(groups.replace(/\d/g, "").split(""));
  if (groupSeparators.size > 1) {
    return false;
  }
  const before = whole.slice(Math.max(0, offset - IDENTIFIER_CONTEXT_WINDOW), offset);
  return /^[XYZ]/i.test(match) ? NIE_CONTEXT_BEFORE.test(before) : DNI_CONTEXT_BEFORE.test(before);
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
