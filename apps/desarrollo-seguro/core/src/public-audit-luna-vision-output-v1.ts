import type {
  PublicAuditLunaVisionLoadV1,
  PublicAuditLunaVisionCaptureIdV1,
} from "./public-audit-luna-vision-captures-v1.js";
import type {
  PublicAuditLunaVisionCaptureReasonCodeV1,
  PublicAuditLunaVisionFailureCodeV1,
  PublicAuditLunaVisionStateV1,
} from "./public-audit-luna-vision-reasons-v1.js";
import type { PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1 } from "./public-audit-luna-vision-limits-v1.js";

/** Salida por captura que emite el modelo (sección 5). Sin texto libre, coordenadas ni confianza numérica. */
export type PublicAuditLunaVisionCaptureOutputV1 = {
  schemaVersion: typeof PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1;
  captureId: PublicAuditLunaVisionCaptureIdV1;
  state: PublicAuditLunaVisionStateV1;
  reasonCode: PublicAuditLunaVisionCaptureReasonCodeV1;
};

/** Captura de una llamada fallida: `indeterminate` con el código de fallo, nunca `absent` (sección 5.1). */
export type PublicAuditLunaVisionFailedCaptureV1 = {
  captureId: PublicAuditLunaVisionCaptureIdV1;
  state: "indeterminate";
  failureCode: PublicAuditLunaVisionFailureCodeV1;
};

/** Resultado de una carga: clasificada por el modelo, o fallida con su código para cada una de sus capturas. */
export type PublicAuditLunaVisionLoadOutputV1 =
  | {
    status: "classified";
    load: PublicAuditLunaVisionLoadV1;
    captures: PublicAuditLunaVisionCaptureOutputV1[];
  }
  | {
    status: "failed";
    load: PublicAuditLunaVisionLoadV1;
    failureCode: PublicAuditLunaVisionFailureCodeV1;
    captures: PublicAuditLunaVisionFailedCaptureV1[];
  };
