import {
  loadOfLunaVisionCaptureIdV1,
  PUBLIC_AUDIT_LUNA_VISION_CAPTURE_IDS_V1,
  PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1,
  type PublicAuditLunaVisionCaptureIdV1,
} from "./public-audit-luna-vision-captures-v1.js";
import type { PublicAuditLunaVisionCaptureInputV1, PublicAuditLunaVisionInputV1 } from "./public-audit-luna-vision-input-v1.js";
import {
  PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1,
} from "./public-audit-luna-vision-limits-v1.js";
import { isPublicAuditLunaVisionCriteriaVersion } from "./public-audit-luna-vision-criteria-v1.js";
import { decodeLunaVisionJpegDataUrlV1 } from "./public-audit-luna-vision-jpeg-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";
import { isLunaVisionOneOf, lunaVisionInvalid } from "./public-audit-luna-vision-primitives-v1.js";

const INPUT_KEYS = ["schemaVersion", "criteriaVersion", "viewport", "captures"] as const;
const CAPTURE_KEYS = ["captureId", "imageJpeg"] as const;
const CAPTURES_PER_CALL = PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1.length;

/**
 * Valida la entrada de una llamada de Luna visual (una carga, tres capturas ordenadas). Rechaza antes de llamar al
 * proveedor: forma, identificadores desconocidos, número de capturas, mezcla de cargas, orden, JPEG inválido.
 * Devuelve una copia limpia con solo los campos del contrato.
 */
export function parsePublicAuditLunaVisionInputV1(input: unknown): PublicAuditLunaVisionInputV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, INPUT_KEYS)) {
    lunaVisionInvalid("luna_vision_input_shape");
  }
  const { schemaVersion, criteriaVersion, viewport, captures } = input;
  if (schemaVersion !== PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1) lunaVisionInvalid("luna_vision_input_schema");
  if (!isPublicAuditLunaVisionCriteriaVersion(criteriaVersion)) lunaVisionInvalid("luna_vision_input_criteria_version");
  if (viewport !== PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1) lunaVisionInvalid("luna_vision_input_viewport");
  if (!Array.isArray(captures) || captures.length !== CAPTURES_PER_CALL) lunaVisionInvalid("luna_vision_input_capture_count");

  const entries = captures.map(parseCaptureEntry);
  const load = loadOfLunaVisionCaptureIdV1(entries[0].captureId);
  if (entries.some((entry) => loadOfLunaVisionCaptureIdV1(entry.captureId) !== load)) {
    lunaVisionInvalid("luna_vision_input_mixed_loads");
  }
  entries.forEach((entry, index) => {
    if (entry.captureId !== `${load}_${PUBLIC_AUDIT_LUNA_VISION_INSTANTS_V1[index]}`) {
      lunaVisionInvalid("luna_vision_input_capture_order");
    }
  });

  return {
    schemaVersion: PUBLIC_AUDIT_LUNA_VISION_INPUT_SCHEMA_VERSION_V1,
    criteriaVersion,
    viewport: PUBLIC_AUDIT_LUNA_VISION_VIEWPORT_V1,
    captures: entries,
  };
}

function parseCaptureEntry(input: unknown): PublicAuditLunaVisionCaptureInputV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, CAPTURE_KEYS)) {
    lunaVisionInvalid("luna_vision_input_capture_shape");
  }
  const { captureId, imageJpeg } = input;
  if (!isLunaVisionOneOf(captureId, PUBLIC_AUDIT_LUNA_VISION_CAPTURE_IDS_V1)) {
    lunaVisionInvalid("luna_vision_input_capture_id");
  }
  decodeLunaVisionJpegDataUrlV1(imageJpeg);
  return { captureId: captureId as PublicAuditLunaVisionCaptureIdV1, imageJpeg: imageJpeg as string };
}
