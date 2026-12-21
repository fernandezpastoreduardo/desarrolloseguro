import {
  captureIdsForLunaVisionLoadV1,
  PUBLIC_AUDIT_LUNA_VISION_LOADS_V1,
  type PublicAuditLunaVisionCaptureIdV1,
} from "./public-audit-luna-vision-captures-v1.js";
import type {
  PublicAuditLunaVisionEvidenceCaptureV1,
  PublicAuditLunaVisionEvidenceRecordV1,
} from "./public-audit-luna-vision-evidence-v1.js";
import {
  PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1,
  PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
  PUBLIC_AUDIT_LUNA_VISION_RETENTION_DAYS_V1,
} from "./public-audit-luna-vision-limits-v1.js";
import { isPublicAuditLunaVisionCriteriaVersion } from "./public-audit-luna-vision-criteria-v1.js";
import {
  isLunaVisionCaptureReasonForState,
  PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1,
  PUBLIC_AUDIT_LUNA_VISION_STATES_V1,
} from "./public-audit-luna-vision-reasons-v1.js";
import {
  isLunaVisionOneOf,
  isLunaVisionSha256Hex,
  lunaVisionInvalid,
} from "./public-audit-luna-vision-primitives-v1.js";
import {
  hasPerformanceExactKeys,
  isPerformanceCanonicalUtc,
  isPerformancePlainRecord,
} from "./public-audit-performance-measurement-primitives-v1.js";

const RECORD_KEYS = [
  "recordVersion",
  "load",
  "attempt",
  "modelId",
  "criteriaVersion",
  "promptSha256",
  "observedAt",
  "retainUntil",
  "captures",
] as const;
const CAPTURE_KEYS = ["captureId", "imageSha256", "state", "reasonCode", "failureCode"] as const;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Valida el registro mínimo de una llamada: hashes, momento, modelo, criterios y resultado por captura. */
export function parsePublicAuditLunaVisionEvidenceRecordV1(input: unknown): PublicAuditLunaVisionEvidenceRecordV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, RECORD_KEYS)) {
    lunaVisionInvalid("luna_vision_evidence_shape");
  }
  const { recordVersion, load, attempt, modelId, criteriaVersion, promptSha256, observedAt, retainUntil, captures } = input;
  if (recordVersion !== PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1) lunaVisionInvalid("luna_vision_evidence_version");
  if (!isLunaVisionOneOf(load, PUBLIC_AUDIT_LUNA_VISION_LOADS_V1)) lunaVisionInvalid("luna_vision_evidence_load");
  if (attempt !== 1 && attempt !== 2) lunaVisionInvalid("luna_vision_evidence_attempt");
  if (modelId !== PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1) lunaVisionInvalid("luna_vision_evidence_model");
  if (!isPublicAuditLunaVisionCriteriaVersion(criteriaVersion)) lunaVisionInvalid("luna_vision_evidence_criteria_version");
  if (!isLunaVisionSha256Hex(promptSha256)) lunaVisionInvalid("luna_vision_evidence_prompt_hash");
  if (!isPerformanceCanonicalUtc(observedAt)) lunaVisionInvalid("luna_vision_evidence_observed_at");
  if (retainUntil !== retentionEnd(observedAt)) lunaVisionInvalid("luna_vision_evidence_retain_until");
  if (!Array.isArray(captures)) lunaVisionInvalid("luna_vision_evidence_captures");

  const expected = captureIdsForLunaVisionLoadV1(load);
  if (captures.length !== expected.length) lunaVisionInvalid("luna_vision_evidence_capture_count");
  return {
    recordVersion: PUBLIC_AUDIT_LUNA_VISION_EVIDENCE_VERSION_V1,
    load,
    attempt,
    modelId: PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
    criteriaVersion,
    promptSha256,
    observedAt,
    retainUntil,
    captures: captures.map((entry, index) => parseEvidenceCapture(entry, expected[index])),
  };
}

function parseEvidenceCapture(
  input: unknown,
  expectedCaptureId: PublicAuditLunaVisionCaptureIdV1,
): PublicAuditLunaVisionEvidenceCaptureV1 {
  if (!isPerformancePlainRecord(input) || !hasPerformanceExactKeys(input, CAPTURE_KEYS)) {
    lunaVisionInvalid("luna_vision_evidence_capture_shape");
  }
  const { captureId, imageSha256, state, reasonCode, failureCode } = input;
  if (captureId !== expectedCaptureId) lunaVisionInvalid("luna_vision_evidence_capture_order");
  if (!isLunaVisionSha256Hex(imageSha256)) lunaVisionInvalid("luna_vision_evidence_image_hash");
  if (failureCode !== null) {
    if (!isLunaVisionOneOf(failureCode, PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1)) {
      lunaVisionInvalid("luna_vision_evidence_failure_code");
    }
    if (state !== "indeterminate" || reasonCode !== null) lunaVisionInvalid("luna_vision_evidence_failed_capture");
    return { captureId: expectedCaptureId, imageSha256, state, reasonCode: null, failureCode };
  }
  if (!isLunaVisionOneOf(state, PUBLIC_AUDIT_LUNA_VISION_STATES_V1)) lunaVisionInvalid("luna_vision_evidence_state");
  if (!isLunaVisionCaptureReasonForState(state, reasonCode)) lunaVisionInvalid("luna_vision_evidence_reason");
  return { captureId: expectedCaptureId, imageSha256, state, reasonCode, failureCode: null };
}

/** Fin de retención: `observedAt` + 30 días, en UTC canónico. */
export function retentionEnd(observedAt: string): string {
  return new Date(Date.parse(observedAt) + PUBLIC_AUDIT_LUNA_VISION_RETENTION_DAYS_V1 * MS_PER_DAY).toISOString();
}
