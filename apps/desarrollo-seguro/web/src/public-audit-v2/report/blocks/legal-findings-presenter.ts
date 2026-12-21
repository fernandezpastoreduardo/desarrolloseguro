import { removePublicAuditLegalConsequenceBlockV1, resolvePublicAuditFindingCopyV1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditReport } from "../report-block.js";
import {
  formatAuditDate,
  getCertaintyLabel,
  getFindingSeverityLabel,
  getLegalActionRouteLabel,
  getLegalConditionLabel,
  getLegalConductLabel,
  getPhaseLabel,
} from "../public-audit-report-copy.js";
import { findingObservedAt, getFindingHeading, resolveSourceTitles, type ReportFinding } from "./findings-shared.js";

export type LegalProvisionModel = {
  key: string;
  lawTitle: string;
  article: string;
  classificationLabel: string;
  actionRouteLabel: string;
  conditionLabels: string[];
  reviewedAt: string;
  sourceTitles: string[];
};

export type LegalFindingCardModel = {
  findingId: string;
  heading: string;
  /** Descripción propia del hallazgo, sin el bloque jurídico común. */
  description: string;
  severityLabel: string;
  certaintyLabel: string;
  phaseLabel: string;
  /** `null` cuando la evidencia citada no trae fecha; nunca se inventa una. */
  observedAt: string | null;
  conductLabel: string | null;
  provisions: LegalProvisionModel[];
  sourceTitles: string[];
};

export type LegalFindingsModel = { cards: LegalFindingCardModel[] };

const CONSEQUENCE_LABELS = {
  infringement: "infracción",
  administrative_offence: "infracción administrativa",
  civil_liability: "responsabilidad civil",
  other: "consecuencia prevista por la fuente",
} as const;

function humanizeCode(value: string): string {
  return value.replace(/[-_]+/gu, " ");
}

function lawTitle(report: PublicAuditReport, lawCode: string): string {
  return report.sources.find(({ sourceRef }) => sourceRef === lawCode)?.title ?? humanizeCode(lawCode);
}

function toCard(report: PublicAuditReport, finding: ReportFinding): LegalFindingCardModel {
  const copy = resolvePublicAuditFindingCopyV1(finding.findingCode);
  const consequence = report.legalConsequences.find(({ findingId }) => findingId === finding.findingId);
  return {
    findingId: finding.findingId,
    heading: getFindingHeading(finding.classification, copy.title),
    description: removePublicAuditLegalConsequenceBlockV1(copy.description),
    severityLabel: getFindingSeverityLabel(finding.severity),
    certaintyLabel: getCertaintyLabel(finding.certainty),
    phaseLabel: getPhaseLabel(finding.phase),
    observedAt: findingObservedAt(report, finding),
    conductLabel: consequence ? getLegalConductLabel(consequence.conductCode) : null,
    provisions: (consequence?.provisions ?? []).map((provision) => ({
      key: `${provision.lawCode}:${provision.version}:${provision.article}`,
      lawTitle: lawTitle(report, provision.lawCode),
      article: provision.article,
      classificationLabel: CONSEQUENCE_LABELS[provision.classification],
      actionRouteLabel: getLegalActionRouteLabel(provision.actionRouteCode),
      conditionLabels: provision.sanction.conditionCodes.map(getLegalConditionLabel),
      reviewedAt: formatAuditDate(provision.reviewedAt),
      sourceTitles: resolveSourceTitles(report, provision.sourceRefs),
    })),
    sourceTitles: resolveSourceTitles(report, finding.sourceRefs),
  };
}

/** Hallazgos legales acreditados (nivel «Incumplimiento legal acreditado»). Sin ellos el bloque no se pinta. */
export function selectLegalFindings(report: PublicAuditReport): LegalFindingsModel | null {
  const accredited = report.findings.filter(({ status, classification }) => status === "accredited" && classification === "legal");
  return accredited.length === 0 ? null : { cards: accredited.map((finding) => toCard(report, finding)) };
}
