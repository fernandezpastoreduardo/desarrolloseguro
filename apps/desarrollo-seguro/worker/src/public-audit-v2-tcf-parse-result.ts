/**
 * Resultados de lectura de la cadena TCF. Un fallo siempre lleva motivo y campo afectado, sin el valor de la cadena.
 */

export const PUBLIC_AUDIT_V2_TCF_FAILURE_REASONS = [
  "not_a_string",
  "empty_segment",
  "too_long",
  "invalid_characters",
  "too_many_segments",
  "truncated",
  "trailing_data",
  "invalid_value",
  "unsupported_version",
  "service_specific_false",
  "duplicate_segment",
  "unknown_segment_type",
  "missing_disclosed_vendors",
] as const;

export type PublicAuditV2TcfFailureReason = (typeof PUBLIC_AUDIT_V2_TCF_FAILURE_REASONS)[number];

export interface PublicAuditV2TcfFailure {
  readonly status: "not_evaluable";
  readonly reason: PublicAuditV2TcfFailureReason;
  /** Ruta lógica del campo o segmento donde se detectó el fallo, p. ej. «core.vendorConsents.bitfield». */
  readonly field: string;
}

export interface PublicAuditV2TcfFailed {
  readonly ok: false;
  readonly failure: PublicAuditV2TcfFailure;
}

export type PublicAuditV2TcfParse<T> = { readonly ok: true; readonly value: T } | PublicAuditV2TcfFailed;

export function publicAuditV2TcfOk<T>(value: T): PublicAuditV2TcfParse<T> {
  return { ok: true, value };
}

export function publicAuditV2TcfFail(reason: PublicAuditV2TcfFailureReason, field: string): PublicAuditV2TcfFailed {
  return { ok: false, failure: { status: "not_evaluable", reason, field } };
}
