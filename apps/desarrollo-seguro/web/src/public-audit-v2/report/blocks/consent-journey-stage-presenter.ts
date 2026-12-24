import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublishedConsentStageStatusV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_STATUS_LABELS,
} from "../../copy/consent-stage-copy.js";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

export type ConsentStageModel = {
  readonly status: PublishedConsentStageStatusV2;
  /** Etiqueta pública: «No aplica», «Evaluada», «No concluyente» o «No evaluada» (dictamen 37, punto 3). */
  readonly label: string;
  /** Párrafos literales, en orden (en «No concluyente», primero el texto común; «No evaluada» solo su literal). */
  readonly paragraphs: readonly string[];
  /** Código del motivo: solo para el detalle técnico. */
  readonly motive: string;
};

/**
 * Cabecera de la etapa de consentimiento. Devuelve `null` si el informe no trae `consentStage` (informes antiguos) o si
 * el estado no corresponde al motivo (combinación que el worker no emite): no se inventa texto para ella.
 */
export function buildConsentStageModel(report: Report): ConsentStageModel | null {
  const stage = "consentStage" in report ? report.consentStage : undefined;
  if (stage === undefined) return null;
  const copy = CONSENT_STAGE_MOTIVE_COPY[stage.motive];
  if (copy.status !== stage.status) return null;
  if (copy.label !== undefined) {
    // «No evaluada»: la comprobación no se ejecutó; no lleva el texto común de «No concluyente».
    return { status: stage.status, label: copy.label, paragraphs: copy.paragraphs, motive: stage.motive };
  }
  return {
    status: stage.status,
    label: CONSENT_STAGE_STATUS_LABELS[stage.status],
    // «No concluyente»: texto común primero; no se repite si el motivo ya lo incluye.
    paragraphs: stage.status === "indeterminate"
      ? [CONSENT_STAGE_INDETERMINATE_COMMON, ...copy.paragraphs.filter((paragraph) => paragraph !== CONSENT_STAGE_INDETERMINATE_COMMON)]
      : copy.paragraphs,
    motive: stage.motive,
  };
}
