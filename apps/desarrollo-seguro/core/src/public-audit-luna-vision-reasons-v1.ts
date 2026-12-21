/**
 * Estados y motivos cerrados del reconocimiento visual (spec «Contrato de salida», 5.1 y 5.2, y «Fallos de la llamada»).
 * Los motivos por captura los emite el modelo; los agregados y `budget_exhausted` los fija el código. No hay texto libre.
 */

export const PUBLIC_AUDIT_LUNA_VISION_STATES_V1 = ["present", "absent", "indeterminate"] as const;
export type PublicAuditLunaVisionStateV1 = (typeof PUBLIC_AUDIT_LUNA_VISION_STATES_V1)[number];

/** Motivos que puede emitir el modelo por captura, agrupados por estado (5.1). */
export const PUBLIC_AUDIT_LUNA_VISION_CAPTURE_REASONS_V1 = {
  present: ["consent_mechanism_visible", "consent_settings_control_visible"],
  absent: ["no_consent_mechanism_visible"],
  indeterminate: ["insufficient_visual_evidence", "capture_not_interpretable"],
} as const satisfies Record<PublicAuditLunaVisionStateV1, readonly string[]>;

export type PublicAuditLunaVisionCaptureReasonCodeV1 =
  (typeof PUBLIC_AUDIT_LUNA_VISION_CAPTURE_REASONS_V1)[PublicAuditLunaVisionStateV1][number];

/**
 * Motivos del estado agregado de análisis (5.2). `present` toma el motivo de su primera captura `present`. El motivo
 * `deterministic_contradiction` no pertenece a este conjunto: es un motivo interno del combinador (sección 6).
 */
export const PUBLIC_AUDIT_LUNA_VISION_AGGREGATE_REASONS_V1 = {
  present: ["consent_mechanism_visible", "consent_settings_control_visible"],
  absent: ["no_consent_mechanism_visible"],
  indeterminate: [
    "budget_exhausted",
    "capture_failed",
    "incomplete_capture_set",
    "mixed_captures",
    "insufficient_visual_evidence",
    "capture_not_interpretable",
  ],
} as const satisfies Record<PublicAuditLunaVisionStateV1, readonly string[]>;

export type PublicAuditLunaVisionAggregateReasonCodeV1 =
  (typeof PUBLIC_AUDIT_LUNA_VISION_AGGREGATE_REASONS_V1)[PublicAuditLunaVisionStateV1][number];

/** Fallos de una llamada, clasificados por el cliente de transporte (no los emite el modelo). `refusal` es subcaso. */
export const PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1 = [
  "model_unavailable",
  "model_timeout",
  "invalid_response",
  "refusal",
] as const;
export type PublicAuditLunaVisionFailureCodeV1 = (typeof PUBLIC_AUDIT_LUNA_VISION_FAILURE_CODES_V1)[number];

export function isLunaVisionCaptureReasonForState(
  state: PublicAuditLunaVisionStateV1,
  reason: unknown,
): reason is PublicAuditLunaVisionCaptureReasonCodeV1 {
  return (PUBLIC_AUDIT_LUNA_VISION_CAPTURE_REASONS_V1[state] as readonly unknown[]).includes(reason);
}

export function isLunaVisionAggregateReasonForState(
  state: PublicAuditLunaVisionStateV1,
  reason: unknown,
): reason is PublicAuditLunaVisionAggregateReasonCodeV1 {
  return (PUBLIC_AUDIT_LUNA_VISION_AGGREGATE_REASONS_V1[state] as readonly unknown[]).includes(reason);
}
