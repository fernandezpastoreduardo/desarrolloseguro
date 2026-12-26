import { CONSENT_JOURNEY_COPY } from "../../copy/consent-journey-copy.js";
import { REPORT_VIEWS_COPY } from "../../copy/report-views-copy.js";
import { getPhaseLabel } from "../public-audit-report-copy.js";
import type { PublicAuditReport } from "../report-block.js";

/** Rótulo de cada paso del recorrido de «Cookies y aviso», por bloque; `null`: el bloque no es un paso. */
export function cookieStepLabel(blockId: string, report: PublicAuditReport): string | null {
  switch (blockId) {
    case "browser-state": return REPORT_VIEWS_COPY.steps.enter;
    case "consent": return noticeStep(report);
    case "browser-state-rejected": return getPhaseLabel("rejected");
    default: return null;
  }
}

/** Solo se dice cuándo apareció si se midió que apareció. */
function noticeStep(report: PublicAuditReport): string {
  const notice = "consentNotice" in report ? report.consentNotice : undefined;
  if (notice?.visible !== "yes" || notice.appearedAfterMs === undefined || notice.appearedAfterMs === null) {
    return CONSENT_JOURNEY_COPY.eyebrow;
  }
  const value = Math.round(notice.appearedAfterMs / 100) / 10;
  return REPORT_VIEWS_COPY.steps.notice(String(value).replace(".", ","));
}
