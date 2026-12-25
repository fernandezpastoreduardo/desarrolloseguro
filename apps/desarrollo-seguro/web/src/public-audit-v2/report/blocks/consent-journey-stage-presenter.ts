import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublishedConsentStageNoteV2, PublishedConsentStageStatusV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_NOTE_COPY,
  CONSENT_STAGE_NOT_APPLICABLE_PARTS,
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
  const all = stage.notes ?? [];
  const replacement = stage.motive === "no_unexempt_cookies_two_loads" ? notApplicableParagraph(all) : null;
  const own = replacement === null ? copy.paragraphs : [replacement.paragraph];
  const notes = replacement === null ? all : all.filter((note) => !replacement.used.includes(note));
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

/**
 * Sustituye a A1 si se vio un aviso o una preferencia. `used` son las notas cuyo texto ya va en el párrafo. `null`: no
 * se vio ninguna de las dos cosas y queda el literal del dictamen.
 */
function notApplicableParagraph(notes: readonly PublishedConsentStageNoteV2[]) {
  const notice = (["consent_notice_signals_observed", "informational_notice_observed"] as const)
    .find((note) => notes.includes(note));
  const preference = notes.includes("web_preference_observed");
  if (notice === undefined && !preference) return null;
  const only = notes.includes("web_preference_is_only_key");
  const parts = CONSENT_STAGE_NOT_APPLICABLE_PARTS;
  const paragraph = [
    ...(notice === undefined ? [] : [CONSENT_STAGE_NOTE_COPY[notice]]),
    ...(preference ? [only ? CONSENT_STAGE_NOTE_COPY.web_preference_is_only_key : parts.preferenceAmongOthers] : []),
    ...(only ? [] : [parts.noSubjectTechnologies]),
    parts.closing,
  ].join(" ");
  const used: PublishedConsentStageNoteV2[] = ["web_preference_is_only_key", ...(notice === undefined ? [] : [notice])];
  return { paragraph, used };
}
