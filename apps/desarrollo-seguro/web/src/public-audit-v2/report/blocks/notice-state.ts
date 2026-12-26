import type { PublicAuditReport } from "../report-block.js";

/** Lo observado sobre el aviso de cookies: se vio, no se vio en ninguna carga, o no se pudo saber (o el informe no lo mide). */
export type NoticeState = "visible" | "absent" | "unknown";

export function selectNoticeState(report: PublicAuditReport): NoticeState {
  const notice = "consentNotice" in report ? (report.consentNotice as { visible?: string } | undefined) : undefined;
  if (notice?.visible === "yes") return "visible";
  if (notice?.visible === "no") return "absent";
  return "unknown";
}

/** El primer paso ofrece pagar y no ofrece rechazar: para rechazar ahí hay que pagar. */
export function rejectRequiresPayment(report: PublicAuditReport): boolean {
  const options = "consentNotice" in report ? report.consentNotice?.options : undefined;
  return options?.includes("pay") === true && !options.includes("reject");
}
