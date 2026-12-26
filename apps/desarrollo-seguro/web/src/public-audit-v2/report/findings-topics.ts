import { selectPendingFindings, type PendingFindingsModel } from "./blocks/pending-findings-presenter.js";
import { withoutInconclusiveBeforeChoice } from "./blocks/inconclusive-before-choice.js";
import type { PublicAuditReport } from "./report-block.js";
import type { ReportViewId } from "./views/report-views.js";

/** Pendientes y pistas de cada vista (R17). Lo que no tiene vista propia se queda en el resumen. */
const COOKIE_HINTS: readonly string[] = ["storage_after_rejection", "consent_signal_inconsistent"];
const CONNECTION_HINTS: readonly string[] = ["external_request_after_rejection", "destination_requires_review"];
const CONNECTION_CODE = /^tracking_(?:request|identifier_request)/u;
const COOKIE_CODE = /^(?:tracking_(?!request|identifier_request)|analytics_|consent_|no_notice_)/u;

function viewOf(topic: { findingCode: string } | { summaryCode: string }): ReportViewId {
  if ("findingCode" in topic) {
    if (CONNECTION_CODE.test(topic.findingCode)) return "conexiones";
    return COOKIE_CODE.test(topic.findingCode) ? "cookies" : "summary";
  }
  if (CONNECTION_HINTS.includes(topic.summaryCode)) return "conexiones";
  return COOKIE_HINTS.includes(topic.summaryCode) ? "cookies" : "summary";
}

export function selectTopicPendingFindings(report: PublicAuditReport, view: ReportViewId): PendingFindingsModel | null {
  return selectPendingFindings(withoutInconclusiveBeforeChoice(report), (topic) => viewOf(topic) === view);
}
