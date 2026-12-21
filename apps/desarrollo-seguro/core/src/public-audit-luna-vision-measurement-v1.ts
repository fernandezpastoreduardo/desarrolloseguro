import {
  PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_METHOD_V1,
  PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1,
} from "./public-audit-luna-vision-limits-v1.js";
import type {
  PublicAuditLunaVisionAggregateReasonCodeV1,
  PublicAuditLunaVisionStateV1,
} from "./public-audit-luna-vision-reasons-v1.js";

/**
 * Resultado combinado publicable del reconocimiento visual (spec sección 5.2 y sección 8, «Publicación»). Es la fila
 * opcional `visualRecognitionMeasurements` del informe V2. No contiene prompt, modelo, motivos por captura ni texto
 * libre: la línea de método la presenta LV6 a partir de `criteriaVersion`. El parser garantiza que `reasonCode`
 * pertenece al `state` indicado.
 */
export type PublicAuditLunaVisionMeasurementV1 = {
  measurementVersion: typeof PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1;
  profile: typeof PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1;
  criteriaVersion: string;
  method: typeof PUBLIC_AUDIT_LUNA_VISION_METHOD_V1;
  observedAt: string;
  state: PublicAuditLunaVisionStateV1;
  reasonCode: PublicAuditLunaVisionAggregateReasonCodeV1;
};
