import {
  PUBLIC_AUDIT_PRUDENT_QUALIFICATION_V1,
  removePublicAuditLegalConsequenceBlockV1,
  isPublicAuditAttemptedOnlyFindingV1,
  resolvePublicAuditFindingCopyV1,
} from "@desarrolloseguro/core/public-audit-published-copy-v1";
import {
  NO_NOTICE_ABSENCE_CHECK_PUBLISHED,
  NO_NOTICE_DISCLAIMER_HEADING,
  NO_NOTICE_FINDING_CODE,
  NO_NOTICE_INCONCLUSIVE_LABEL,
  NO_NOTICE_INCONCLUSIVE_TEXT,
  NO_NOTICE_QUALIFIED_NOTE,
  NO_NOTICE_SPECIFIC_DISCLAIMER,
  TRACKER_STORAGE_FINDING_CODE,
} from "../../copy/no-notice-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import {
  formatAuditDate,
  getCertaintyLabel,
  getFindingSeverityLabel,
  getLegalActionRouteLabel,
  getLegalConductLabel,
  getPhaseLabel,
} from "../public-audit-report-copy.js";
import { findingObservedAt, getFindingHeading, resolveSourceTitles, type ReportFinding } from "./findings-shared.js";
import { selectApprovedPlainDetail, selectPlainFindingText } from "./finding-plain-text.js";
import { measurementConditions } from "./measurement-conditions.js";

export type LegalProvisionModel = {
  key: string;
  lawTitle: string;
  article: string;
  actionRouteLabel: string;
  reviewedAt: string;
  sourceTitles: string[];
};

/** Complementos del hallazgo de ausencia de aviso (T5): su relación con la regla A y su descargo específico. */
export type NoNoticeCardModel = {
  qualifiedNote: string;
  disclaimerHeading: string;
  disclaimer: readonly string[];
};

export type LegalFindingCardModel = {
  findingId: string;
  heading: string;
  /** Frase llana encima de la tarjeta; `null` si el código no tiene una propia. */
  plainTitle: string | null;
  /** Frase aprobada con su «Qué hacer» (dictamen 43 §12), completa; `null` en el resto. */
  plainDetail: { happens: string; todo: string | null } | null;
  /** Párrafos de la descripción propia del hallazgo, sin el bloque jurídico común. */
  descriptionParagraphs: string[];
  /** Solo el hallazgo de ausencia de aviso lo trae. */
  noNotice: NoNoticeCardModel | null;
  severityLabel: string;
  certaintyLabel: string;
  phaseLabel: string;
  /** `null` cuando la evidencia citada no trae fecha; nunca se inventa una. */
  observedAt: string | null;
  /** Condiciones de medición según la fase y el caso del hallazgo. */
  conditions: string;
  conductLabel: string | null;
  provisions: LegalProvisionModel[];
  sourceTitles: string[];
};

/** Estado «No concluyente» de la comprobación de ausencia de aviso (R10); nunca dice que no haya aviso. */
export type AbsenceNoticeModel = { label: string; text: string };

export type LegalFindingsModel = {
  cards: LegalFindingCardModel[];
  /** Hay cookies de seguimiento antes de elegir (regla A) y la ausencia de aviso no está acreditada. */
  absenceNotice: AbsenceNoticeModel | null;
};

/**
 * Artículo que se muestra como requisito para cada precepto publicado. El informe guarda el artículo de la tipificación
 * (38.4.g); no se muestra ni se recalcula. Un precepto sin requisito registrado no se pinta.
 */
const REQUIREMENT_ARTICLES: Readonly<Record<string, string>> = { "es-lssi:38.4.g": "22.2" };

function requirementArticle(provision: { lawCode: string; article: string }): string | undefined {
  return REQUIREMENT_ARTICLES[`${provision.lawCode}:${provision.article}`];
}

function humanizeCode(value: string): string {
  return value.replace(/[-_]+/gu, " ");
}

function lawTitle(report: PublicAuditReport, lawCode: string): string {
  return report.sources.find(({ sourceRef }) => sourceRef === lawCode)?.title ?? humanizeCode(lawCode);
}

function toCard(report: PublicAuditReport, finding: ReportFinding): LegalFindingCardModel {
  const attempted = "evidence" in report && isPublicAuditAttemptedOnlyFindingV1(finding, report.evidence);
  const copy = resolvePublicAuditFindingCopyV1(finding.findingCode, finding.acceptedVersions, attempted);
  const consequence = (report.legalConsequences ?? []).find(({ findingId }) => findingId === finding.findingId);
  const approved = selectApprovedPlainDetail(finding, report);
  return {
    findingId: finding.findingId,
    plainTitle: selectPlainFindingText(finding, report)?.title ?? null,
    plainDetail: approved ? { happens: approved.happens, todo: approved.todo ?? null } : null,
    heading: getFindingHeading(finding.classification, copy.title),
    // El literal prudente ya es la explicación del bloque: no se repite en la tarjeta.
    descriptionParagraphs: removePublicAuditLegalConsequenceBlockV1(copy.description).split("\n\n")
      .filter((paragraph) => paragraph !== PUBLIC_AUDIT_PRUDENT_QUALIFICATION_V1),
    noNotice: finding.findingCode === NO_NOTICE_FINDING_CODE
      ? { qualifiedNote: NO_NOTICE_QUALIFIED_NOTE, disclaimerHeading: NO_NOTICE_DISCLAIMER_HEADING, disclaimer: NO_NOTICE_SPECIFIC_DISCLAIMER }
      : null,
    severityLabel: getFindingSeverityLabel(finding.severity),
    certaintyLabel: getCertaintyLabel(finding.certainty),
    phaseLabel: getPhaseLabel(finding.phase),
    observedAt: findingObservedAt(report, finding),
    conditions: measurementConditions(report, finding),
    conductLabel: consequence ? getLegalConductLabel(consequence.conductCode, attempted) : null,
    provisions: (consequence?.provisions ?? []).flatMap((provision) => {
      const article = requirementArticle(provision);
      return article === undefined ? [] : [{
        key: `${provision.lawCode}:${provision.version}:${provision.article}`,
        lawTitle: lawTitle(report, provision.lawCode),
        article,
        actionRouteLabel: getLegalActionRouteLabel(provision.actionRouteCode),
        reviewedAt: formatAuditDate(provision.reviewedAt),
        sourceTitles: resolveSourceTitles(report, provision.sourceRefs),
      }];
    }),
    sourceTitles: resolveSourceTitles(report, finding.sourceRefs),
  };
}

/** Hallazgos legales acreditados (nivel «Hallazgo jurídico acreditado»). Sin ellos el bloque no se pinta. */
export function selectLegalFindings(report: PublicAuditReport): LegalFindingsModel | null {
  const accredited = report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal");
  if (accredited.length === 0) return null;
  const hasCode = (code: string) => accredited.some(({ findingCode }) => findingCode === code);
  const absenceNotice = NO_NOTICE_ABSENCE_CHECK_PUBLISHED && hasCode(TRACKER_STORAGE_FINDING_CODE) && !hasCode(NO_NOTICE_FINDING_CODE)
    ? { label: NO_NOTICE_INCONCLUSIVE_LABEL, text: NO_NOTICE_INCONCLUSIVE_TEXT }
    : null;
  return { cards: accredited.map((finding) => toCard(report, finding)), absenceNotice };
}
