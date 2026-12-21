import {
  captureIdsForLunaVisionLoadV1,
  PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1,
  type PublicAuditLunaVisionCaptureOutputV1,
  type PublicAuditLunaVisionCaptureReasonCodeV1,
  type PublicAuditLunaVisionFailureCodeV1,
  type PublicAuditLunaVisionLoadOutputV1,
  type PublicAuditLunaVisionLoadV1,
  type PublicAuditLunaVisionStateV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2AbsenceEvidenceFactsV2 } from "./public-audit-v2-absence-evidence.js";

/** Constructores de entradas sintéticas para las pruebas del combinador de ausencia de aviso. No contienen datos reales. */

type CaptureSpecV2 = { state: PublicAuditLunaVisionStateV1; reasonCode: PublicAuditLunaVisionCaptureReasonCodeV1 };

export const ABSENT_CAPTURE: CaptureSpecV2 = { state: "absent", reasonCode: "no_consent_mechanism_visible" };
export const PRESENT_CAPTURE: CaptureSpecV2 = { state: "present", reasonCode: "consent_mechanism_visible" };
export const INDETERMINATE_CAPTURE: CaptureSpecV2 = { state: "indeterminate", reasonCode: "insufficient_visual_evidence" };

/** Carga clasificada con sus tres capturas en orden. */
export function classifiedLoadV2(
  load: PublicAuditLunaVisionLoadV1,
  captures: readonly CaptureSpecV2[] = [ABSENT_CAPTURE, ABSENT_CAPTURE, ABSENT_CAPTURE],
): PublicAuditLunaVisionLoadOutputV1 {
  const ids = captureIdsForLunaVisionLoadV1(load);
  return {
    status: "classified",
    load,
    captures: captures.map((capture, position) => ({
      schemaVersion: PUBLIC_AUDIT_LUNA_VISION_OUTPUT_SCHEMA_VERSION_V1,
      captureId: ids[position],
      state: capture.state,
      reasonCode: capture.reasonCode,
    }) satisfies PublicAuditLunaVisionCaptureOutputV1),
  };
}

/** Carga fallida: `indeterminate` con el código de fallo para cada una de sus capturas. */
export function failedLoadV2(
  load: PublicAuditLunaVisionLoadV1,
  failureCode: PublicAuditLunaVisionFailureCodeV1,
): PublicAuditLunaVisionLoadOutputV1 {
  return {
    status: "failed",
    load,
    failureCode,
    captures: captureIdsForLunaVisionLoadV1(load).map((captureId) => ({
      captureId,
      state: "indeterminate" as const,
      failureCode,
    })),
  };
}

/** Seis capturas absent válidas (dos cargas clasificadas). */
export function allAbsentLoadsV2(): PublicAuditLunaVisionLoadOutputV1[] {
  return [classifiedLoadV2("load1"), classifiedLoadV2("load2")];
}

export function allPresentFirstLoadV2(): PublicAuditLunaVisionLoadOutputV1[] {
  return [classifiedLoadV2("load1", [PRESENT_CAPTURE, ABSENT_CAPTURE, ABSENT_CAPTURE]), classifiedLoadV2("load2")];
}

export function allIndeterminateLoadsV2(): PublicAuditLunaVisionLoadOutputV1[] {
  return [classifiedLoadV2("load1", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE]),
    classifiedLoadV2("load2", [INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE, INDETERMINATE_CAPTURE])];
}

/** Hechos de evidencia que cumplen E1 a E7 y tienen un recuento de cookies no exentas. */
export function completeAbsenceFactsV2(
  overrides: Partial<PublicAuditV2AbsenceEvidenceFactsV2> = {},
): PublicAuditV2AbsenceEvidenceFactsV2 {
  return {
    cleanProfile: true,
    completeObservation: true,
    loadsConcordant: true,
    declaredLocation: true,
    publishableEvidence: true,
    nonExemptCookiesBeforeChoice: 2,
    ...overrides,
  };
}
