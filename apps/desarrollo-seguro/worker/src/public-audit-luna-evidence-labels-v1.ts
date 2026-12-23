/**
 * Etiquetas de sustitución del enmascarado de evidencias de Luna (LV5c, `public-audit-v2-luna-vision.md`, sección 14.4;
 * dictamen #14 §4.a, decidido por el abogado). Constantes puras, sin lógica.
 *
 * Los corchetes distinguen las sustituciones de DesarrolloSeguro del contenido original: el fragmento enmascarado no se
 * presenta como reproducción literal íntegra.
 *
 * El enmascarador (`public-audit-luna-evidence-masking-v1.ts`) detecta y etiqueta correos, teléfonos y datos numéricos
 * ambiguos. Las demás etiquetas existen para los datos personales que se identifiquen por otra vía (nombres, direcciones,
 * identificadores, credenciales y otros datos personales); el texto libre no las detecta (sección 8.1, fuera de alcance).
 */

export const PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1 = "[CORREO ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1 = "[TELÉFONO ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1 = "[DATO NUMÉRICO ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_NAME_PLACEHOLDER_V1 = "[NOMBRE ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_ADDRESS_PLACEHOLDER_V1 = "[DIRECCIÓN ENMASCARADA]";
export const PUBLIC_AUDIT_LUNA_IDENTIFIER_PLACEHOLDER_V1 = "[IDENTIFICADOR ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_CONFIDENTIAL_PLACEHOLDER_V1 = "[DATO CONFIDENCIAL ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_PERSONAL_DATA_PLACEHOLDER_V1 = "[DATO PERSONAL ENMASCARADO]";
/** DNI y NIE (dictamen #15 §8.a, decidido por el abogado; sustituye a la etiqueta de datos personales previa). */
export const PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1 = "[DNI ENMASCARADO]";
export const PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1 = "[NIE ENMASCARADO]";

/** Todas las etiquetas definitivas: las de la tabla 4.a del dictamen #14 y las de DNI y NIE del dictamen #15. */
export const PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1 = [
  PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NAME_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_ADDRESS_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_IDENTIFIER_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_CONFIDENTIAL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PERSONAL_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_DNI_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NIE_PLACEHOLDER_V1,
] as const;

export type PublicAuditLunaPlaceholderV1 = (typeof PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1)[number];
