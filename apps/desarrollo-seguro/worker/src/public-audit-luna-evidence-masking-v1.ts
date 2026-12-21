/**
 * Enmascarado de datos personales evidentes (correos y teléfonos) en fragmentos de texto de evidencias de Luna
 * (LV5, `public-audit-v2-luna-vision.md`, sección 8). Módulo puro, sin estado.
 *
 * Criterios:
 * - Correos: `local@dominio.tld` con TLD de letras. No se enmascaran `user@host` sin punto (ni el userinfo de URLs,
 *   que va precedido de `/`), ni menciones `@usuario`.
 * - Teléfonos con prefijo internacional (`+CC` o `0034`) o españoles de 9 cifras que empiezan por 6-9, con espacios,
 *   puntos o guiones entre cifras.
 * - No se enmascara una cifra pegada a letras, dígitos, `_`, `/`, `=`, `?`, `&`, `#`, `%`, `@`, `.`, `+` o `-`
 *   (URLs, ids, hashes, UUID, marcas de tiempo, fechas e IP quedan intactos).
 *
 * Limitación conocida: un número de 9 cifras que empiece por 6-9 y aparezca suelto en texto libre se trata como teléfono.
 */

export const PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1 = "[correo]";
export const PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1 = "[teléfono]";

export type PublicAuditLunaMaskedTextV1 = {
  text: string;
  maskedEmails: number;
  maskedPhones: number;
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

// Teléfono español de 9 cifras que empieza por 6-9, con prefijo 0034 opcional.
const SPANISH_PHONE_PATTERN = new RegExp(`${PHONE_BEFORE}(?:0034[ .\\-]?)?[6-9](?:[ .\\-]?\\d){8}${PHONE_AFTER}`, "gu");

/** Enmascara correos y teléfonos evidentes. Devuelve el texto y el número de sustituciones (sin contenido original). */
export function maskPublicAuditLunaPersonalDataV1(text: string): PublicAuditLunaMaskedTextV1 {
  if (typeof text !== "string") {
    throw new PublicAuditLunaMaskingErrorV1();
  }
  let maskedEmails = 0;
  let maskedPhones = 0;

  const withoutEmails = text.replace(EMAIL_PATTERN, () => {
    maskedEmails += 1;
    return PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1;
  });
  const withoutInternational = withoutEmails.replace(INTERNATIONAL_PHONE_PATTERN, () => {
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });
  const masked = withoutInternational.replace(SPANISH_PHONE_PATTERN, () => {
    maskedPhones += 1;
    return PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1;
  });

  return { text: masked, maskedEmails, maskedPhones };
}
