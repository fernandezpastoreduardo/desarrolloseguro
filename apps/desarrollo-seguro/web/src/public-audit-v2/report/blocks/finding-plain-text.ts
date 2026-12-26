import { isPublicAuditAttemptedOnlyFindingV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import { IDENTIFIER_AFTER_REJECT, KEY_POINT_BY_FINDING_CODE, PERSISTS_AFTER_REJECT, TRACKING_BEFORE_CHOICE_BY_NOTICE, type ApprovedKeyPointText, type KeyPointText } from "../../copy/key-points-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { quoteRejectButton } from "./after-reject-wording.js";
import { selectNoticeState } from "./notice-state.js";

type Finding = PublicAuditReport["findings"][number];

/** «cookies» solo si todas las filas observadas tras rechazar son cookies; si no está probado, «tecnologías». */
function storageNoun(finding: Finding, report: PublicAuditReport): "cookies" | "tecnologías" {
  const rows = report.evidence.filter((row) => finding.evidenceRefs.includes(row.evidenceRef) && row.phase === "rejected");
  return rows.length > 0 && rows.every((row) => row.type === "cookie") ? "cookies" : "tecnologías";
}

/** Nombres de los destinatarios tal como el informe ya los publica antes de elegir; sin ellos no se nombra ninguno. */
function recipientsOf(finding: Finding, report: PublicAuditReport): string[] {
  const ids = new Set(report.evidence.flatMap((row) =>
    finding.evidenceRefs.includes(row.evidenceRef) && row.type === "identifier_transmission" ? [row.providerId] : []));
  const loads = "beforeChoiceConnections" in report ? report.beforeChoiceConnections?.loads ?? [] : [];
  const published = loads.flatMap(({ rows, stored }) => [...rows, ...stored]);
  return [...new Set(published.flatMap(({ providerId, provider }) =>
    providerId !== null && provider !== null && ids.has(providerId) ? [provider] : []))];
}

/** Frase llana vigente de un hallazgo, o `undefined` si su código no tiene una propia. */
export function selectPlainFindingText(finding: Finding, report: PublicAuditReport): KeyPointText | undefined {
  if (finding.findingCode === "tracking_storage_before_choice") return TRACKING_BEFORE_CHOICE_BY_NOTICE[selectNoticeState(report)];
  if (finding.findingCode === "tracking_storage_persists_after_reject") {
    const point = PERSISTS_AFTER_REJECT(storageNoun(finding, report));
    return { ...point, happens: quoteRejectButton(point.happens, report) };
  }
  if (finding.findingCode === "tracking_identifier_after_reject") {
    const point = IDENTIFIER_AFTER_REJECT(recipientsOf(finding, report), isPublicAuditAttemptedOnlyFindingV1(finding, report.evidence));
    return { ...point, happens: quoteRejectButton(point.happens, report) };
  }
  return KEY_POINT_BY_FINDING_CODE[finding.findingCode];
}

/**
 * Frase completa que el dictamen 43 §12 aprobó con su «Qué hacer» incluido y que no se recorta: seguimiento antes de
 * elegir con el aviso visible y seguimiento que sigue tras rechazar. El identificador que se envía tras rechazar lleva
 * además su texto provisional (GA-1 a GA-3). El resto de hallazgos solo llevan el título.
 */
export function selectApprovedPlainDetail(finding: Finding, report: PublicAuditReport): ApprovedKeyPointText | undefined {
  const approved = finding.findingCode === "tracking_storage_persists_after_reject" ||
    finding.findingCode === "tracking_identifier_after_reject" ||
    (finding.findingCode === "tracking_storage_before_choice" && selectNoticeState(report) === "visible");
  // Las dos aprobadas son justo las que llevan `happens` y `todo`.
  return approved ? selectPlainFindingText(finding, report) as ApprovedKeyPointText : undefined;
}
