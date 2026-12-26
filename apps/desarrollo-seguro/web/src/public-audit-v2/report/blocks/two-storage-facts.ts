import { REPORT_NOTES_COPY } from "../../copy/report-notes-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { quoteRejectButton, rejectionShowsPresenceOnly } from "./after-reject-wording.js";

const BEFORE_CHOICE = ["tracking_storage_before_choice"];
const AFTER_REJECT = ["tracking_storage_persists_after_reject", "tracking_storage_appears_after_reject"];

/**
 * Explicación llana cuando el informe acredita los dos hechos (antes de elegir y tras el rechazo), que restan por
 * separado. El hallazgo tras el rechazo solo existe con un rechazo aplicado; aquí no se vuelve a decidir.
 */
export function selectTwoStorageFactsNote(report: PublicAuditReport): string | null {
  const accredited = (codes: readonly string[]) =>
    report.findings.some((finding) => finding.status === "accredited" && codes.includes(finding.findingCode));
  if (!accredited(BEFORE_CHOICE) || !accredited(AFTER_REJECT)) return null;
  const note = rejectionShowsPresenceOnly(report) ? REPORT_NOTES_COPY.twoStorageFactsPresence : REPORT_NOTES_COPY.twoStorageFacts;
  return quoteRejectButton(note, report);
}
