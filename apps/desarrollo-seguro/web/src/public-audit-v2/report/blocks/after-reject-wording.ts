import type { PublicAuditReport } from "../report-block.js";

/** Hallazgos que acreditan instalación o transmisión posterior al rechazo, no solo presencia. */
const ACTIVITY_AFTER_REJECT = ["tracking_storage_appears_after_reject", "tracking_identifier_after_reject"];
const PRESENCE_AFTER_REJECT = "tracking_storage_persists_after_reject";

/** El informe solo acredita que el almacenamiento seguía presente tras rechazar (dictamen 52). */
export function rejectionShowsPresenceOnly(report: PublicAuditReport): boolean {
  const codes = report.findings.filter(({ status }) => status === "accredited").map(({ findingCode }) => findingCode);
  return codes.includes(PRESENCE_AFTER_REJECT) && !codes.some((code) => ACTIVITY_AFTER_REJECT.includes(code));
}

/**
 * Nombra el botón con el texto que se registró al pulsarlo. Sin texto publicado, o si las cargas no coinciden, se
 * conserva «Rechazar».
 */
export function quoteRejectButton(text: string, report: PublicAuditReport): string {
  const clicked = "consentClicks" in report ? report.consentClicks ?? [] : [];
  const labels = new Set(clicked.map((click) => click.text));
  const [label] = labels;
  return labels.size === 1 && label ? text.replaceAll("«Rechazar»", () => `«${label}»`) : text;
}
