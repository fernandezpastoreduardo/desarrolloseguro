import { NO_NOTICE_FINDING_CODE } from "../../copy/no-notice-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { withoutInconclusiveBeforeChoice } from "./inconclusive-before-choice.js";

/** Cada consejo lleva la observación que lo activa. Son excluyentes: con hallazgo, solo reclamar (R13). */
export type VisitorAdviceModel =
  | { readonly advice: "complaint"; readonly trigger: "accredited-tracking-finding" }
  | { readonly advice: "configure-not-tried"; readonly trigger: "notice-accept-pay-configure" };

export function selectVisitorAdvice(report: PublicAuditReport): VisitorAdviceModel | null {
  const tracked = withoutInconclusiveBeforeChoice(report).findings.some(({ status, classification, findingCode }) =>
    status === "accredited" && classification === "legal" && (findingCode.startsWith("tracking_") || findingCode === NO_NOTICE_FINDING_CODE));
  if (tracked) return { advice: "complaint", trigger: "accredited-tracking-finding" };
  const options: readonly string[] = ("consentNotice" in report ? report.consentNotice?.options : undefined) ?? [];
  if (["accept", "pay", "configure"].every((option) => options.includes(option))) {
    return { advice: "configure-not-tried", trigger: "notice-accept-pay-configure" };
  }
  return null;
}
