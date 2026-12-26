import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import type { PublishedConsentStageNoteV2, PublishedConsentStageStatusV2 } from "@desarrolloseguro/core/public-audit-published-consent-stage-v2";
import {
  CONSENT_STAGE_INDETERMINATE_COMMON,
  CONSENT_STAGE_MOTIVE_COPY,
  CONSENT_STAGE_NOTE_COPY,
  CONSENT_STAGE_NOT_APPLICABLE_PARTS,
  CONSENT_STAGE_STATUS_LABELS,
  RECOGNIZED_EXEMPTION_UNDETERMINED_LITERAL,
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
  const replacement = stage.motive === "no_unexempt_cookies_two_loads"
    ? notApplicableParagraph(all) ?? noticeWithoutOptionsParagraph(report)
    : null;
  const own = replacement === null ? copy.paragraphs : [replacement.paragraph];
  const notes = replacement === null ? all : all.filter((note) => !replacement.used.includes(note));
  return {
    status: stage.status,
    label: CONSENT_STAGE_STATUS_LABELS[stage.status],
    paragraphs: [
      ...(stage.status === "indeterminate" ? [CONSENT_STAGE_INDETERMINATE_COMMON] : []),
      ...own,
      ...notes.flatMap((note) => noteParagraphs(note, stage.motive)),
    ],
    motive: stage.motive,
  };
}

/** La nota de reCAPTCHA lleva además su literal cuando el motivo de la etapa es otro. */
function noteParagraphs(note: PublishedConsentStageNoteV2, motive: string): string[] {
  return note === "recaptcha_exemption_undetermined" && motive !== "recognized_exemption_undetermined"
    ? [CONSENT_STAGE_NOTE_COPY[note], RECOGNIZED_EXEMPTION_UNDETERMINED_LITERAL]
    : [CONSENT_STAGE_NOTE_COPY[note]];
}

/**
 * El informe dice que se vio un aviso sin opciones y la etapa no trae nota de aviso: A1 («ni mecanismos destinados a
 * gestionarlo») lo contradiría. Se usa el literal de indicios ya publicado, sin llamarlo informativo.
 */
function noticeWithoutOptionsParagraph(report: Report) {
  const notice = "consentNotice" in report ? report.consentNotice : undefined;
  if (notice?.visible !== "yes" || notice.options.length > 0) return null;
  return notApplicableParagraph(["consent_notice_signals_observed"]);
}

/**
 * Sustituye a A1 si se vio un aviso o una preferencia. `used` son las notas que ya van en el párrafo o que no aplican (la
 * preferencia deja de ser el único hallazgo si se vio un aviso). `null`: queda el literal del dictamen n.º 16.
 */
function notApplicableParagraph(notes: readonly PublishedConsentStageNoteV2[]) {
  const preference = notes.includes("web_preference_observed");
  const parts = CONSENT_STAGE_NOT_APPLICABLE_PARTS;
  const tail = [parts.noSubjectTechnologies, parts.closing];
  const used: PublishedConsentStageNoteV2[] = ["web_preference_is_only_key"];
  if (notes.includes("informational_notice_observed")) {
    used.push("informational_notice_observed");
    return { paragraph: CONSENT_STAGE_NOTE_COPY.informational_notice_observed, used };
  }
  if (notes.includes("consent_notice_signals_observed")) {
    used.push("consent_notice_signals_observed");
    return { paragraph: [CONSENT_STAGE_NOTE_COPY.consent_notice_signals_observed, ...tail].join(" "), used };
  }
  if (!preference) return null;
  const paragraph = notes.includes("web_preference_is_only_key")
    ? CONSENT_STAGE_NOTE_COPY.web_preference_is_only_key
    : [parts.preferenceAmongOthers, ...tail].join(" ");
  return { paragraph, used };
}
