import { NO_NOTICE_FINDING_CODE, TRACKER_STORAGE_FINDING_CODE } from "../../copy/no-notice-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { selectSingleScore } from "./security-dimension-model.js";

const BEFORE_CHOICE_COOKIE_CODES: readonly string[] = [TRACKER_STORAGE_FINDING_CODE, NO_NOTICE_FINDING_CODE];

function isBeforeChoiceCookies(finding: PublicAuditReport["findings"][number]): boolean {
  return finding.status === "accredited" && BEFORE_CHOICE_COOKIE_CODES.includes(finding.findingCode);
}

/**
 * Dictamen 43 §2, solo presentación: un informe de una metodología anterior acredita cookies antes de elegir sin haber
 * medido la visibilidad del mecanismo de consentimiento (`consentNotice`). El dato publicado no se toca.
 */
export function hasInconclusiveBeforeChoice(report: PublicAuditReport): boolean {
  const measured = "consentNotice" in report && report.consentNotice !== undefined;
  return !measured && selectSingleScore(report) === undefined && report.findings.some(isBeforeChoiceCookies);
}

/** El informe tal como se presentan sus hallazgos: sin el que queda «No concluyente» ni sus consecuencias legales. */
export function withoutInconclusiveBeforeChoice(report: PublicAuditReport): PublicAuditReport {
  if (!hasInconclusiveBeforeChoice(report)) return report;
  const hidden = new Set(report.findings.filter(isBeforeChoiceCookies).map(({ findingId }) => findingId));
  return {
    ...report,
    findings: report.findings.filter(({ findingId }) => !hidden.has(findingId)),
    ...(report.legalConsequences === undefined ? {} : {
      legalConsequences: report.legalConsequences.filter(({ findingId }) => !hidden.has(findingId)),
    }),
  } as PublicAuditReport;
}
