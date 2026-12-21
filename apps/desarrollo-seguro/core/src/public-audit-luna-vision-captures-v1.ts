/**
 * Identificadores cerrados de las capturas del reconocimiento visual de Luna (spec «Capturas» y «Contrato de entrada» de
 * agentic-guidelines/desarrollo-seguro/public-audit-v2-luna-vision.md). Tres instantes por carga, dos cargas por análisis.
 */

export const PUBLIC_AUDIT_LUNA_VISION_LOADS_V1 = ["load1", "load2"] as const;
export type PublicAuditLunaVisionLoadV1 = (typeof PUBLIC_AUDIT_LUNA_VISION_LOADS_V1)[number];

/** Orden fijo de instantes dentro de cada carga. La entrada y la salida deben seguir esta misma posición. */
export const PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1 = [
  "dom_content_loaded",
  "load_plus_2s",
  "load_plus_5s",
] as const;
export type PublicAuditLunaVisionInstantV1 = (typeof PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1)[number];

/** Los seis identificadores cerrados (spec sección 3). */
export const PUBLIC_AUDIT_LUNA_VISION_CAPTURE_IDS_V1 = [
  "load1_dom_content_loaded",
  "load1_load_plus_2s",
  "load1_load_plus_5s",
  "load2_dom_content_loaded",
  "load2_load_plus_2s",
  "load2_load_plus_5s",
] as const;
export type PublicAuditLunaVisionCaptureIdV1 = (typeof PUBLIC_AUDIT_LUNA_VISION_CAPTURE_IDS_V1)[number];

/** Identificadores de una carga en su orden de instante. */
export function captureIdsForLunaVisionLoadV1(load: PublicAuditLunaVisionLoadV1): PublicAuditLunaVisionCaptureIdV1[] {
  return PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1.map((instant) => `${load}_${instant}` as PublicAuditLunaVisionCaptureIdV1);
}

/** Carga a la que pertenece un identificador de captura (`load1_…` → `load1`). */
export function loadOfLunaVisionCaptureIdV1(captureId: PublicAuditLunaVisionCaptureIdV1): PublicAuditLunaVisionLoadV1 {
  return captureId.split("_")[0] as PublicAuditLunaVisionLoadV1;
}
