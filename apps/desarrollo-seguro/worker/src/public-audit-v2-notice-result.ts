/**
 * Resultado cerrado del detector negativo de aviso (V2, T1). No contiene textos, URLs ni valores de cookies: solo
 * estados, códigos de motivo, identificadores del catálogo y recuentos.
 */

export const PUBLIC_AUDIT_V2_NOTICE_DETECTOR_VERSION = "notice-detector-v1";

export const PUBLIC_AUDIT_V2_NOTICE_STATES = [
  "notice_present_recognized",
  "notice_present_not_recognized",
  "absent_untruncated",
  "not_evaluable_truncated",
] as const;

export type PublicAuditV2NoticeState = (typeof PUBLIC_AUDIT_V2_NOTICE_STATES)[number];

export const PUBLIC_AUDIT_V2_NOTICE_REASONS = [
  "tree_truncated",
  "dom_truncated",
  "budget_exhausted",
  "time_exhausted",
  "frame_inaccessible",
  "tcf_api_present",
  "generic_notice_signal",
  "accept_control_present",
  "settings_control_present",
  "reject_control_present",
  "multiple_reject_controls",
] as const;

export type PublicAuditV2NoticeReason = (typeof PUBLIC_AUDIT_V2_NOTICE_REASONS)[number];

export type PublicAuditV2NoticeDetection = {
  state: PublicAuditV2NoticeState;
  reasons: readonly PublicAuditV2NoticeReason[];
  /** Identificadores del catálogo de CMP reconocidos (no URLs ni nombres de dominio). */
  recognizedCmpIds: readonly string[];
  detectorVersion: string;
  catalogVersion: string;
  counts: {
    scopesWalked: number;
    nodesWalked: number;
    inaccessibleFrames: number;
  };
};
