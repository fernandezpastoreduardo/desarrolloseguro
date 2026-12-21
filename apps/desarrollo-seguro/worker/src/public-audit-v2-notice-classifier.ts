import type { PublicAuditV2NoticeSignals } from "./public-audit-v2-notice-walker.js";
import type { PublicAuditV2NoticeTruncationReason } from "./public-audit-v2-notice-snapshot.js";
import type { PublicAuditV2NoticeReason, PublicAuditV2NoticeState } from "./public-audit-v2-notice-result.js";

export type PublicAuditV2NoticeVerdict = {
  state: PublicAuditV2NoticeState;
  reasons: readonly PublicAuditV2NoticeReason[];
  recognizedCmpIds: readonly string[];
};

const TRUNCATION_REASON_MAP: Record<PublicAuditV2NoticeTruncationReason, PublicAuditV2NoticeReason> = {
  tree: "tree_truncated",
  dom: "dom_truncated",
  budget: "budget_exhausted",
  time: "time_exhausted",
};

/**
 * Convierte las señales en un estado cerrado. Orden de prioridad:
 * 1. un CMP del catálogo reconocido es aviso presente reconocido, aunque la captura esté truncada;
 * 2. cualquier otra señal (API TCF, contenedor genérico, control de aceptación, configuración o rechazo) es aviso
 *    presente no reconocido, sin infracción;
 * 3. sin señales, la ausencia solo se acredita si no hay truncado ni iframe inaccesible; en otro caso, no evaluable.
 */
export function classifyNoticeSignals(
  signals: PublicAuditV2NoticeSignals,
  truncation: PublicAuditV2NoticeTruncationReason | null,
): PublicAuditV2NoticeVerdict {
  if (signals.recognizedCmpIds.length > 0) {
    return { state: "notice_present_recognized", reasons: [], recognizedCmpIds: signals.recognizedCmpIds };
  }

  const reasons: PublicAuditV2NoticeReason[] = [];
  if (signals.tcfApiPresent) reasons.push("tcf_api_present");
  if (signals.genericNoticeSignal) reasons.push("generic_notice_signal");
  if (signals.acceptControl) reasons.push("accept_control_present");
  if (signals.settingsControl) reasons.push("settings_control_present");
  if (signals.rejectControl) reasons.push("reject_control_present");
  if (signals.multipleRejectControls) reasons.push("multiple_reject_controls");
  if (reasons.length > 0) {
    return { state: "notice_present_not_recognized", reasons, recognizedCmpIds: [] };
  }

  const blockers: PublicAuditV2NoticeReason[] = [];
  if (truncation !== null) blockers.push(TRUNCATION_REASON_MAP[truncation]);
  if (signals.inaccessibleFrames > 0) blockers.push("frame_inaccessible");
  if (blockers.length > 0) {
    return { state: "not_evaluable_truncated", reasons: blockers, recognizedCmpIds: [] };
  }
  return { state: "absent_untruncated", reasons: [], recognizedCmpIds: [] };
}
