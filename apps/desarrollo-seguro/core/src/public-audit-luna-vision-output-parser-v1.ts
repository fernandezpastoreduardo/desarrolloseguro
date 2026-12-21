import {
  captureIdsForLunaVisionLoadV1,
  PUBLIC_AUDIT_LUNA_VISION_LOADS_V1,
  type PublicAuditLunaVisionLoadV1,
} from "./public-audit-luna-vision-captures-v1.js";
import {
  type PublicAuditLunaVisionCaptureOutputV1,
  type PublicAuditLunaVisionFailedCaptureV1,
  type PublicAuditLunaVisionLoadOutputV1,
} from "./public-audit-luna-vision-output-v1.js";
import { PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1 } from "./public-audit-luna-vision-limits-v1.js";
import {
  isLunaVisionCaptureReasonForState,
  PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1,
  PUBLIC_AUDIT_LUNA_VISION_STATES_V1,
  type PublicAuditLunaVisionFailureCodeV1,
} from "./public-audit-luna-vision-reasons-v1.js";
import { isLunaVisionOneOf, lunaVisionInvalid } from "./public-audit-luna-vision-primitives-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";

const CAPTURE_OUTPUT_KEYS = ["schemaVersion", "captureId", "state", "reasonCode"] as const;
const FAILED_CAPTURE_KEYS = ["captureId", "state", "failureCode"] as const;
const CLASSIFIED_KEYS = ["status", "load", "captures"] as const;
const FAILED_KEYS = ["status", "load", "failureCode", "captures"] as const;

/**
 * Valida la salida cruda del modelo para una carga: una entrada por captura, en el mismo orden que la entrada, con
 * esquema estricto. Cualquier desviación lanza un código cerrado; el cliente de transporte la clasifica como
 * `invalid_response`.
 */
export function parsePublicAuditLunaVisionCaptureOutputsV1(
  input: unknown,
  load: PublicAuditLunaVisionLoadV1,
): PublicAuditLunaVisionCaptureOutputV1[] {
  const expected = captureIdsForLunaVisionLoadV1(load);
  if (!Array.isArray(input) || input.length !== expected.length) lunaVisionInvalid("luna_vision_output_capture_count");
  return input.map((entry, index) => {
    if (!isPerformancePlainRecord(entry) || !hasPerformanceExactKeys(entry, CAPTURE_OUTPUT_KEYS)) {
      lunaVisionInvalid("luna_vision_output_capture_shape");
    }
    const { schemaVersion, captureId, state, reasonCode } = entry;
    if (schemaVersion !== PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1) lunaVisionInvalid("luna_vision_output_schema");
    if (captureId !== expected[index]) lunaVisionInvalid("luna_vision_output_capture_order");
    if (!isLunaVisionOneOf(state, PUBLIC_AUDIT_LUNA_VISION_STATES_V1)) lunaVisionInvalid("luna_vision_output_state");
    if (!isLunaVisionCaptureReasonForState(state, reasonCode)) lunaVisionInvalid("luna_vision_output_reason");
    return {
      schemaVersion: PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1,
      captureId: expected[index],
      state,
      reasonCode,
    };
  });
}

/** Valida el resultado de una carga ya clasificado (clasificado o fallido) con su forma exacta. */
export function parsePublicAuditLunaVisionLoadOutputV1(input: unknown): PublicAuditLunaVisionLoadOutputV1 {
  if (!isPerformancePlainRecord(input)) lunaVisionInvalid("luna_vision_load_output_shape");
  const { status, load } = input;
  if (!isLunaVisionOneOf(load, PUBLIC_AUDIT_LUNA_VISION_LOADS_V1)) lunaVisionInvalid("luna_vision_load_output_load");
  if (status === "classified") {
    if (!hasPerformanceExactKeys(input, CLASSIFIED_KEYS)) lunaVisionInvalid("luna_vision_load_output_shape");
    return { status, load, captures: parsePublicAuditLunaVisionCaptureOutputsV1(input.captures, load) };
  }
  if (status === "failed") {
    if (!hasPerformanceExactKeys(input, FAILED_KEYS)) lunaVisionInvalid("luna_vision_load_output_shape");
    const failureCode = input.failureCode;
    if (!isLunaVisionOneOf(failureCode, PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1)) {
      lunaVisionInvalid("luna_vision_load_output_failure_code");
    }
    return { status, load, failureCode, captures: parseFailedCaptures(input.captures, load, failureCode) };
  }
  return lunaVisionInvalid("luna_vision_load_output_status");
}

/** Construye el resultado de una carga fallida: `indeterminate` con el mismo código para sus tres capturas. */
export function createPublicAuditLunaVisionFailedLoadOutputV1(
  load: PublicAuditLunaVisionLoadV1,
  failureCode: PublicAuditLunaVisionFailureCodeV1,
): PublicAuditLunaVisionLoadOutputV1 {
  return {
    status: "failed",
    load,
    failureCode,
    captures: captureIdsForLunaVisionLoadV1(load).map((captureId) => ({ captureId, state: "indeterminate", failureCode })),
  };
}

function parseFailedCaptures(
  input: unknown,
  load: PublicAuditLunaVisionLoadV1,
  failureCode: PublicAuditLunaVisionFailureCodeV1,
): PublicAuditLunaVisionFailedCaptureV1[] {
  const expected = captureIdsForLunaVisionLoadV1(load);
  if (!Array.isArray(input) || input.length !== expected.length) lunaVisionInvalid("luna_vision_load_output_capture_count");
  return input.map((entry, index) => {
    if (!isPerformancePlainRecord(entry) || !hasPerformanceExactKeys(entry, FAILED_CAPTURE_KEYS)) {
      lunaVisionInvalid("luna_vision_load_output_capture_shape");
    }
    if (entry.captureId !== expected[index]) lunaVisionInvalid("luna_vision_output_capture_order");
    if (entry.state !== "indeterminate" || entry.failureCode !== failureCode) {
      lunaVisionInvalid("luna_vision_load_output_capture_state");
    }
    return { captureId: expected[index], state: "indeterminate", failureCode };
  });
}

