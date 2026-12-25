/**
 * INC56: causa publicable de una búsqueda del control de rechazo concluida sin localizarlo (spec de rechazo, «Búsqueda
 * concluida»). El paso de rechazo dice que no hay control; el detector de aviso, sobre las dos cargas de la etapa de
 * consentimiento, dice si se encontró un aviso. Solo devuelve códigos cerrados, nunca textos de la página.
 */
import { detectPublicAuditV2Notice } from "./public-audit-v2-notice-detector.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

export type PublicAuditV2RejectSearchLimitation =
  | "consent_notice_not_located"
  | "consent_reject_option_not_located"
  | "consent_reject_control_not_located";

/** `reject_signal`: el detector ve un control de rechazo que el paso no localizó; la búsqueda no concluye. */
export type PublicAuditV2NoticeSearch = "present" | "absent" | "unknown" | "reject_signal";

export function noticeSearchOf(
  loads: ReadonlyArray<{
    readonly snapshot?: PublicAuditV2NoticeSnapshot;
    readonly controlNodes: ReadonlyArray<{ readonly consentContainer?: boolean | null }>;
    readonly floatingCookieNotice?: true;
  }>,
): PublicAuditV2NoticeSearch {
  const detections = loads.flatMap(({ snapshot }) =>
    snapshot === undefined ? [] : [{ truncation: snapshot.truncation, ...detectPublicAuditV2Notice(snapshot) }]);
  if (detections.some(({ reasons }) => reasons.includes("reject_control_present") || reasons.includes("multiple_reject_controls"))) {
    return "reject_signal";
  }
  // «Hay aviso» exige un control dentro de un contenedor de consentimiento que menciona cookies (criterio Q13).
  if (loads.some(({ controlNodes }) => controlNodes.some((node) => node.consentContainer === true))) return "present";
  // O un aviso casero superpuesto, reconocido por varias señales a la vez.
  if (loads.some(({ floatingCookieNotice }) => floatingCookieNotice === true)) return "present";
  // Un diálogo genérico (p. ej. un asistente oculto) no es un aviso: cualquier otra señal deja la duda.
  const absent = detections.length === loads.length && detections.length > 0 && detections.every((detection) =>
    detection.truncation === null && detection.counts.inaccessibleFrames === 0 &&
    detection.recognizedCmpIds.length === 0 && detection.reasons.every((reason) => reason === "generic_notice_signal"));
  return absent ? "absent" : "unknown";
}

/** `undefined`: la búsqueda no concluyó y no hay causa que publicar. */
export function rejectSearchLimitationOf(
  notice: PublicAuditV2NoticeSearch | undefined,
): PublicAuditV2RejectSearchLimitation | undefined {
  if (notice === "reject_signal") return undefined;
  if (notice === "present") return "consent_reject_option_not_located";
  return notice === "absent" ? "consent_notice_not_located" : "consent_reject_control_not_located";
}
