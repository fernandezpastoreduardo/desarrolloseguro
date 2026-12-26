import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import {
  CONSENT_EQUIVALENT_CHOICE_COPY,
  CONSENT_NOTICE_COPY,
  CONSENT_NOTICE_ORDER_COPY,
  CONSENT_NOTICE_OFFER_COPY,
  CONSENT_NOTICE_OPTION_LABELS,
} from "../../copy/consent-notice-copy.js";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

type ConsentNoticeSource = NonNullable<Extract<Report, { consentNotice?: unknown }>["consentNotice"]>;

export type ConsentNoticeModel = {
  /** Frases llanas con lo medido, en orden. */
  readonly sentences: readonly string[];
};

/** `null` si el informe no trae nada del aviso (informes anteriores o medición apagada): no se pinta nada. */
export function buildConsentNoticeModel(report: Report): ConsentNoticeModel | null {
  const sentences = [...noticeSentences(report), ...choiceSentences(report)];
  return sentences.length === 0 ? null : { sentences };
}

/** El botón sustituto de «Rechazar» y lo observado después. Si se pulsó «rechazar», lo cuentan las fases. */
export function choiceSentences(report: Report): string[] {
  const choice = "consentChoice" in report ? report.consentChoice : undefined;
  if (choice === undefined || choice.buttonLabel === null || !choice.trackingObserved) return [];
  const observed = CONSENT_EQUIVALENT_CHOICE_COPY.observed(choice.buttonLabel);
  return choice.choice === "functional_only" ? [observed, CONSENT_EQUIVALENT_CHOICE_COPY.functionalExclusions] : [observed];
}

function noticeSentences(report: Report): string[] {
  const notice = "consentNotice" in report ? report.consentNotice : undefined;
  if (notice === undefined) return [];
  const sentences: string[] = [];
  if (notice.visible === "yes") {
    const when = whenSentence(notice.appearedAfterMs ?? 0, notice.visibleWithoutScrolling);
    const options = notice.options.map((option) => CONSENT_NOTICE_OPTION_LABELS[option]);
    const informativeOnly = options.length === 0 && "consentStage" in report && report.consentStage?.status === "not_applicable";
    sentences.push(informativeOnly ? CONSENT_NOTICE_COPY.informativeOnly(when) : options.length === 0
      ? CONSENT_NOTICE_COPY.visibleWithoutOptions(when)
      : CONSENT_NOTICE_COPY.visibleWithOptions(joinList(options), when));
  } else if (notice.visible === "no") {
    sentences.push(CONSENT_NOTICE_COPY.none(seconds(notice.observedMs)));
  } else {
    sentences.push(notice.loadsAgree ? CONSENT_NOTICE_COPY.undetermined : CONSENT_NOTICE_COPY.undeterminedDisagree);
  }
  if (notice.visible === "yes") sentences.push(...offerSentences(notice));
  const order = CONSENT_NOTICE_ORDER_COPY[notice.trackingOrder];
  if (order !== null) sentences.push(order);
  return sentences;
}

/** Solo hechos vistos: ninguna frase sin su dato; sin calificar. */
function offerSentences(notice: NonNullable<ConsentNoticeSource>): string[] {
  const sentences: string[] = [];
  if (notice.buttons !== undefined && notice.buttons.length > 0) {
    sentences.push(CONSENT_NOTICE_OFFER_COPY.buttons(notice.buttons.map(({ label }) => `«${label}»`).join(", ")));
  }
  if (notice.declaredPartners !== undefined) sentences.push(CONSENT_NOTICE_OFFER_COPY.declaredPartners(notice.declaredPartners));
  if (notice.options.includes("pay") && !notice.options.includes("reject")) sentences.push(CONSENT_NOTICE_OFFER_COPY.payToReject);
  if (notice.purposeRejectInConfigure === true) sentences.push(CONSENT_NOTICE_OFFER_COPY.rejectPerPurpose);
  return sentences;
}

function whenSentence(appearedAfterMs: number, withoutScrolling: boolean | null): string {
  const tail = withoutScrolling === true ? CONSENT_NOTICE_COPY.withoutScrolling
    : withoutScrolling === false ? CONSENT_NOTICE_COPY.needsScrolling : ".";
  return `${CONSENT_NOTICE_COPY.appeared(seconds(appearedAfterMs))}${tail}`;
}

/** Segundos con un decimal si no son enteros; coma decimal española. */
function seconds(ms: number): string {
  const value = Math.round(ms / 100) / 10;
  return Number.isInteger(value) ? String(value) : String(value).replace(".", ",");
}

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}
