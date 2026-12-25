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
  /** Etiqueta pública: «No aplica», «Evaluada» o «No concluyente». */
  readonly label: string;
  /** Párrafos literales del dictamen n.º 16, en orden (en «No concluyente», primero el texto común). */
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
  return {
    status: stage.status,
    label: CONSENT_STAGE_STATUS_LABELS[stage.status],
    // El texto común no se repite si el motivo ya lo incluye (motivo de rechazo no observado, CAP4).
    paragraphs: stage.status === "indeterminate"
      ? [CONSENT_STAGE_INDETERMINATE_COMMON, ...copy.paragraphs.filter((paragraph) => paragraph !== CONSENT_STAGE_INDETERMINATE_COMMON)]
      : copy.paragraphs,
    motive: stage.motive,
  };
}
