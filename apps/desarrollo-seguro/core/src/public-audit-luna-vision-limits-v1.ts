/**
 * Cotas y constantes fijas del reconocimiento visual de Luna (spec «Capturas», «Contrato de entrada», sección 8 y
 * sección 9). Son validaciones del contrato, no umbrales de producto.
 */

/** Perfil único (Q2): escritorio. */
export const PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1 = "desktop" as const;

export const PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1 = "desktop_1350x940" as const;

/**
 * Rango de dimensiones de cada JPEG («ancho ≈1024 px», P10). Decisión de este contrato: ±2,4 % en ancho y altura
 * acorde con la relación 1350×940 reducida a 1024 px de ancho (≈713 px). Pendiente de validación del desarrollador.
 */
export const PUBLIC_AUDIT_LUNA_VISION_JPEG_WIDTH_RANGE_V1 = { minimum: 1000, maximum: 1048 } as const;
export const PUBLIC_AUDIT_LUNA_VISION_JPEG_HEIGHT_RANGE_V1 = { minimum: 680, maximum: 740 } as const;

/** Tope de 512 KiB por JPEG decodificado (P10). */
export const PUBLIC_AUDIT_LUNA_VISION_JPEG_MAX_BYTES_V1 = 512 * 1024;

/** Retención de la captura original y del registro, desde `observedAt` (Q5). */
export const PUBLIC_AUDIT_LUNA_VISION_RETENTION_DAYS_V1 = 30;

/** Modelo fijo (sección 9). La respuesta debe devolverlo tal cual. */
export const PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1 = "gpt-6-luna" as const;

export const PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1 = "luna-vision-input-v1" as const;
export const PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1 = "luna-vision-output-v1" as const;
export const PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1 = "public-audit-luna-vision-evidence-v1" as const;
export const PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1 = "public-audit-luna-vision-measurement-v1" as const;

/** Método publicable: la línea de método concreta la presenta la tarea LV6 con `criteriaVersion`. */
export const PUBLIC_AUDIT_LUNA_VISION_METHOD_V1 = "ai_assisted_visual_recognition" as const;
