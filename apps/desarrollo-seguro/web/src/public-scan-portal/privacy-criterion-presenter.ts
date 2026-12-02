import type { PrivacyAssessment } from "@desarrolloseguro/core/privacy-score";
import type { PublicReport } from "./public-scan-contract.js";
import { getCheckStatusLabel } from "./report-criterion-copy.js";

export function isConsentNotRequired(assessment: PrivacyAssessment): boolean {
  if (assessment.policyVersion === "privacy-v1") return false;
  const audit = assessment.evidence.cookieAudit;
  const initialCriterion = assessment.criteria.find(({ id }) => id === "preference-before-tracking");
  const legacyResult = audit?.initial?.complete === true && audit.initial.cookieCount === 0 &&
    audit.accept.status === "not_applicable" && audit.reject.status === "not_applicable" &&
    initialCriterion?.status === "evaluated" && initialCriterion.confirmedFindings === 0 && initialCriterion.unknownFindings === 0;
  if (assessment.policyVersion === "privacy-v2") return legacyResult;
  const notice = audit?.informationNoticeAcknowledgement;
  const noticeInventoryComplete = !notice || notice.status === "not_applicable" ||
    notice.status === "evaluated" && [notice.beforeChoice, notice.afterChoice, notice.afterReload]
      .every((snapshot) => snapshot?.complete === true && snapshot.cookieCount === 0);
  return legacyResult && noticeInventoryComplete;
}

export function getPrivacyCriterionStatusLabel(status: string, assessment: PrivacyAssessment): string {
  if (status === "not_applicable") {
    if (assessment.policyVersion === "privacy-v1") return getCheckStatusLabel(status);
    if (assessment.policyVersion === "privacy-v2") {
      return isConsentNotRequired(assessment) ? "Seguro · sin cookies no técnicas" : "Sin flujo de consentimiento";
    }
    return isConsentNotRequired(assessment) ? "Verificado · sin cookies en el flujo comprobado" : "Sin flujo de consentimiento";
  }
  return getCheckStatusLabel(status);
}

export function getPrivacyCriterionVisualStatus(status: string, assessment: PrivacyAssessment): string {
  return status === "not_applicable" && isConsentNotRequired(assessment) ? "pass" : status;
}

export function getPrivacyAssessmentScoreLabel(assessment: PrivacyAssessment): string {
  const coverage = `${assessment.assessedCriteria} de ${assessment.totalCriteria} criterios evaluados`;
  const consentCoverage = assessment.policyVersion === "privacy-v1"
    ? `${assessment.notApplicableCriteria} no aplican`
    : assessment.policyVersion === "privacy-v2" && isConsentNotRequired(assessment)
      ? "no se requiere consentimiento · sin cookies no técnicas"
      : assessment.policyVersion === "privacy-v3" && isConsentNotRequired(assessment)
    ? "sin cookies en el flujo comprobado"
      : `${assessment.notApplicableCriteria} sin flujo de consentimiento`;
  const pending = `${assessment.unknownCriteria} sin resultado · ${consentCoverage}`;
  if (assessment.score === null) return `Sin puntuación · ${coverage} · ${pending}`;
  const provisional = assessment.policyVersion === "privacy-v1" && assessment.unknownCriteria > 0;
  return `${assessment.score}/100${provisional ? " provisional" : ""} · ${coverage} · ${pending}`;
}

export function getPrivacyCriterionEvidenceSummary(
  criterionId: string,
  assessment: NonNullable<PublicReport["privacyAssessment"]>,
): string | null {
  const audit = assessment.evidence.cookieAudit;
  const criterion = assessment.criteria.find((item) => item.id === criterionId);
  if (criterionId === "preference-before-tracking") {
    const initial = audit?.initial
      ? describeCookieSnapshot("Primera visita, antes de elegir", audit.initial)
      : "No se capturó un inventario verificable de la primera visita.";
    const notice = audit?.informationNoticeAcknowledgement;
    return notice && notice.status !== "not_applicable"
      ? `${initial} Aviso informativo: ${describeCookieFlow("tras pulsar «Entendido»", notice)}`
      : initial;
  }
  if (criterionId === "contextual-excess") {
    if (isConsentNotRequired(assessment)) {
      if (assessment.policyVersion === "privacy-v2") {
        return "Inventario inicial completo: 0 cookies observadas y sin indicios catalogados de almacenamiento no técnico. No se requiere consentimiento.";
      }
      return "Inventario de cookies completo: no se observaron cookies en las fases capturadas del flujo.";
    }
    return audit
      ? describeCookieFlow("Aceptación", audit.accept)
      : "El informe no contiene capturas de cookies después de aceptar.";
  }
  if (["choice-parity", "rejection-persistence", "vendor-controls"].includes(criterionId) &&
      criterion?.status === "not_applicable" && isConsentNotRequired(assessment)) {
    if (assessment.policyVersion === "privacy-v2") {
      return "No se necesitan controles de aceptación o rechazo: el inventario inicial completo no encontró cookies no técnicas.";
    }
    return "No se observaron cookies durante el flujo comprobado; no se atribuye al sitio un uso posterior no capturado.";
  }
  if (criterionId === "rejection-persistence") {
    return audit
      ? describeCookieFlow("Rechazo", audit.reject)
      : "El informe no contiene capturas de cookies después de rechazar.";
  }
  if (criterionId === "choice-parity" && criterion) {
    return criterion.status === "unknown"
      ? "No se publicó evidencia suficiente para comparar la visibilidad y las acciones de aceptar y rechazar."
      : `Criterio evaluado: ${criterion.confirmedFindings} hallazgos confirmados y ${criterion.unknownFindings} observaciones sin confirmar sobre las opciones de consentimiento.`;
  }
  if (criterionId === "vendor-controls" && criterion) {
    const providers = assessment.evidence.providers;
    return criterion.status === "unknown"
      ? `No se publicó evidencia suficiente sobre controles individuales de proveedores${providers.length ? `; proveedores identificados en la visita: ${providers.join(", ")}` : ""}.`
      : `Controles de proveedores evaluados: ${criterion.confirmedFindings} hallazgos confirmados y ${criterion.unknownFindings} observaciones sin confirmar.`;
  }
  return null;
}

function describeCookieFlow(
  label: string,
  flow: NonNullable<NonNullable<PublicReport["privacyAssessment"]>["evidence"]["cookieAudit"]>["accept"],
): string {
  const statusLabel = flow.status === "evaluated" ? "capturas completadas"
    : flow.status === "not_applicable" ? "no aplica" : "sin resultado";
  return `${label}: ${statusLabel}. ${describeCookieSnapshot("antes de elegir", flow.beforeChoice)} ${describeCookieSnapshot("después de elegir", flow.afterChoice)} ${describeCookieSnapshot("después de recargar", flow.afterReload)}`;
}

function describeCookieSnapshot(
  label: string,
  snapshot: NonNullable<NonNullable<PublicReport["privacyAssessment"]>["evidence"]["cookieAudit"]>["initial"],
): string {
  if (!snapshot) return `${label}: sin captura.`;
  if (!snapshot.complete || snapshot.cookieCount === null) return `${label}: inventario incompleto.`;
  if (snapshot.cookieCount === 0) return `${label}: no se observaron cookies.`;
  const examples = snapshot.cookies.map(({ name, domain }) => `${name} (${domain})`);
  const exampleText = examples.length > 0 ? ` Muestras: ${examples.join(", ")}.` : " No se encontraron cookies catalogadas.";
  return `${label}: ${snapshot.cookieCount} cookies observadas; ${snapshot.matchedCookieCount} coincidencias de catálogo.${exampleText}`;
}
