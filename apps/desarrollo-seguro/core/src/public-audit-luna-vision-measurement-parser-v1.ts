import type { PublicAuditLunaVisionMeasurementV1 } from "./public-audit-luna-vision-measurement-v1.js";
import {
  PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_METHOD_V1,
  PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1,
} from "./public-audit-luna-vision-limits-v1.js";
import { isPublicAuditLunaVisionCriteriaVersion } from "./public-audit-luna-vision-criteria-v1.js";
import {
  isLunaVisionAggregateReasonForState,
  PUBLIC_AUDIT_LUNA_VISION_STATES_V1,
} from "./public-audit-luna-vision-reasons-v1.js";
import { isLunaVisionOneOf, lunaVisionInvalid } from "./public-audit-luna-vision-primitives-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformanceCanonicalUtc,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";

const ROW_KEYS = [
  "measurementVersion",
  "profile",
  "criteriaVersion",
  "method",
  "observedAt",
  "state",
  "reasonCode",
] as const;

/** Valida la fila combinada publicable: estado, motivo agregado del mismo estado, método y versión de criterios. */
export function parsePublicAuditLunaVisionMeasurementV1(input: unknown): PublicAuditLunaVisionMeasurementV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, ROW_KEYS)) {
    lunaVisionInvalid("luna_vision_measurement_shape");
  }
  const { measurementVersion, profile, criteriaVersion, method, observedAt, state, reasonCode } = input;
  if (measurementVersion !== PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1) {
    lunaVisionInvalid("luna_vision_measurement_version");
  }
  if (profile !== PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1) lunaVisionInvalid("luna_vision_measurement_profile");
  if (!isPublicAuditLunaVisionCriteriaVersion(criteriaVersion)) lunaVisionInvalid("luna_vision_measurement_criteria_version");
  if (method !== PUBLIC_AUDIT_LUNA_VISION_METHOD_V1) lunaVisionInvalid("luna_vision_measurement_method");
  if (!isPerformanceCanonicalUtc(observedAt)) lunaVisionInvalid("luna_vision_measurement_observed_at");
  if (!isLunaVisionOneOf(state, PUBLIC_AUDIT_LUNA_VISION_STATES_V1)) lunaVisionInvalid("luna_vision_measurement_state");
  if (!isLunaVisionAggregateReasonForState(state, reasonCode)) lunaVisionInvalid("luna_vision_measurement_reason");
  return {
    measurementVersion: PUBLIC_AUDIT_LUNA_VISION_MEASUREMENT_VERSION_V1,
    profile: PUBLIC_AUDIT_LUNA_VISION_PROFILE_V1,
    criteriaVersion,
    method: PUBLIC_AUDIT_LUNA_VISION_METHOD_V1,
    observedAt,
    state,
    reasonCode,
  };
}

/** Campo opcional del informe: exactamente una fila, de escritorio. Ausente cuando la bandera está apagada. */
export function parsePublicAuditLunaVisionMeasurementsV1(input: unknown): PublicAuditLunaVisionMeasurementV1[] {
  if (!Array.isArray(input) || input.length !== 1) lunaVisionInvalid("luna_vision_measurement_row_count");
  return input.map((row) => parsePublicAuditLunaVisionMeasurementV1(row));
}
