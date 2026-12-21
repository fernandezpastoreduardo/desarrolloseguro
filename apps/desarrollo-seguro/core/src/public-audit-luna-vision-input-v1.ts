import type { PublicAuditLunaVisionCaptureIdV1 } from "./public-audit-luna-vision-captures-v1.js";
import type {
  PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1,
} from "./public-audit-luna-vision-limits-v1.js";

/** Captura de entrada: identificador cerrado y JPEG en data URL base64. No lleva otros campos. */
export type PublicAuditLunaVisionCaptureInputV1 = {
  captureId: PublicAuditLunaVisionCaptureIdV1;
  imageJpeg: string;
};

/** Entrada de una llamada: las tres capturas de una carga, en orden de instante (sección 4). */
export type PublicAuditLunaVisionInputV1 = {
  schemaVersion: typeof PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1;
  criteriaVersion: string;
  viewport: typeof PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1;
  captures: PublicAuditLunaVisionCaptureInputV1[];
};
