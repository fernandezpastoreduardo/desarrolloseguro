import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublishedConsentStageStatusV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_NOTE_COPY,
  CONSENT_STAGE_PREFERENCE_NOT_APPLICABLE,
  CONSENT_STAGE_STATUS_LABELS,
} from "../../copy/consent-stage-copy.js";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

export type ConsentStageModel = {
  readonly status: PublishedConsentStageStatusV2;
  /** Etiqueta pública: «No aplica», «Evaluada» o «No concluyente». */
  readonly label: string;
  /** Párrafos del dictamen n.º 16, en orden (en «No concluyente», primero el texto común), y después las notas. */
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
  let own = copy.paragraphs;
  let notes = stage.notes ?? [];
  if (stage.motive === "no_unexempt_cookies_two_loads" && notes.includes("web_preference_observed")) {
    // La frase de «solo una preferencia» sustituye al literal en su sitio y no se repite entre las notas.
    own = notes.includes("web_preference_is_only_key")
      ? [`${CONSENT_STAGE_NOTE_COPY.web_preference_is_only_key} Esta comprobación no resulta aplicable dentro del alcance del análisis realizado.`]
      : [CONSENT_STAGE_PREFERENCE_NOT_APPLICABLE];
    notes = notes.filter((note) => note !== "web_preference_is_only_key");
  }
  return {
    status: stage.status,
    label: CONSENT_STAGE_STATUS_LABELS[stage.status],
    paragraphs: [
      ...(stage.status === "indeterminate" ? [CONSENT_STAGE_INDETERMINATE_COMMON] : []),
      ...own,
      ...notes.map((note) => CONSENT_STAGE_NOTE_COPY[note]),
    ],
    motive: stage.motive,
  };
}
