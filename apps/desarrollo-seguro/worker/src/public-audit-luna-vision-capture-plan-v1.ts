import type { PublicAuditLunaVisionInstantV1 } from "@desarrolloseguro/core";

/**
 * Parámetros fijos de la captura visual de Luna (spec `public-audit-v2-luna-vision.md`, sección 3 y LV2). Son constantes
 * del contrato, no umbrales de producto.
 */

/** Perfil de escritorio: viewport en píxeles CSS. Único perfil visual (Q2). */
export const LUNA_VISION_CAPTURE_VIEWPORT_V1 = { width: 1350, height: 940 } as const;

/** Ancho de salida tras el escalado del navegador (P10, 1024 px). La altura se deriva de la proporción del viewport. */
export const LUNA_VISION_CAPTURE_OUTPUT_WIDTH_V1 = 1024;

/**
 * Calidad JPEG (0-100). La spec no la fija: decisión de implementación de LV2 para que las capturas quepan en 512 KiB.
 * Pendiente de revisión del desarrollador.
 */
export const LUNA_VISION_CAPTURE_JPEG_QUALITY_V1 = 70;

/** Plazo para que el documento alcance `DOMContentLoaded` antes de dar el instante por no alcanzado. */
export const LUNA_VISION_CAPTURE_DOM_CONTENT_LOADED_TIMEOUT_MS_V1 = 10_000;

/** Desplazamiento respecto al evento `load` de cada instante (sección 3). `dom_content_loaded` no tiene desplazamiento. */
export const LUNA_VISION_CAPTURE_AFTER_LOAD_MS_V1: Readonly<Record<PublicAuditLunaVisionInstantV1, number | null>> = {
  dom_content_loaded: null,
  load_plus_2s: 2_000,
  load_plus_5s: 5_000,
};
