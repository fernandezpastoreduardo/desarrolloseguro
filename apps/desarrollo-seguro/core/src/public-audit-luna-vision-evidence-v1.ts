import type {
  PublicAuditLunaVisionCaptureIdV1,
  PublicAuditLunaVisionLoadV1,
} from "./public-audit-luna-vision-captures-v1.js";
import type {
  PublicAuditLunaVisionCaptureReasonCodeV1,
  PublicAuditLunaVisionFailureCodeV1,
  PublicAuditLunaVisionStateV1,
} from "./public-audit-luna-vision-reasons-v1.js";
import type {
  PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
} from "./public-audit-luna-vision-limits-v1.js";

/**
 * Resultado de una captura dentro del registro: clasificada (`state` y `reasonCode`) o fallida (`indeterminate` con
 * `failureCode`). Exactamente uno de los dos motivos está presente.
 */
export type PublicAuditLunaVisionEvidenceCaptureV1 = {
  captureId: PublicAuditLunaVisionCaptureIdV1;
  imageSha256: string;
  state: PublicAuditLunaVisionStateV1;
  reasonCode: PublicAuditLunaVisionCaptureReasonCodeV1 | null;
  failureCode: PublicAuditLunaVisionFailureCodeV1 | null;
};

/**
 * Registro interno mínimo por llamada (spec sección 8). No contiene imagen, cuerpo de petición o respuesta, clave ni
 * datos de página. Tras `retainUntil` la captura original se borra y este registro permanece (LV5).
 */
export type PublicAuditLunaVisionEvidenceRecordV1 = {
  recordVersion: typeof PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1;
  load: PublicAuditLunaVisionLoadV1;
  attempt: 1 | 2;
  modelId: typeof PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1;
  criteriaVersion: string;
  promptSha256: string;
  observedAt: string;
  retainUntil: string;
  captures: PublicAuditLunaVisionEvidenceCaptureV1[];
};
