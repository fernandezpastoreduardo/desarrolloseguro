import { KEY_POINTS_COPY } from "../../../copy/key-points-copy.js";
import { TRANSPARENCY_SIGNAL_TEXTS } from "../../../copy/transparency-copy.js";
import type { PublicAuditReport } from "../../report-block.js";
import { choiceSentences } from "../consent-notice-presenter.js";
import { rejectRequiresPayment } from "../notice-state.js";
import type { KeyFact } from "./key-fact.js";

/**
 * (a) Pagar para rechazar (dictamen 53, punto 12) o botón sustituto de «Rechazar» (REJ2). El sustituto no se repite
 * cuando ya lo cuentan la nota L4 bajo la cifra (`statedByScore`) o el hallazgo jurídico de persistencia.
 */
export function selectRejectAlternativeFact(report: PublicAuditReport, statedByScore: boolean): KeyFact | null {
  if (rejectRequiresPayment(report)) {
    return fact("paid-reject", KEY_POINTS_COPY.paidRejectTitle, [TRANSPARENCY_SIGNAL_TEXTS["TR-B4"]]);
  }
  const persists = report.findings.some(({ findingCode, status }) =>
    status === "accredited" && findingCode === "tracking_storage_persists_after_reject");
  if (statedByScore || persists) return null;
  const sentences = choiceSentences(report);
  return sentences.length === 0 ? null : fact("substitute-reject", null, sentences);
}

function fact(id: string, title: string | null, sentences: readonly string[]): KeyFact {
  return { id, pictogram: "cookie", tag: null, title, sentences };
}
