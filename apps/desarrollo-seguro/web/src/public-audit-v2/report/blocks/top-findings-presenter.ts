import type { PublicAuditReport } from "../report-block.js";
import { findingObservedAt, type ReportFinding } from "./findings-shared.js";
import { legalFindingCardId } from "./legal-finding-card-id.js";
import { selectLegalFindings, type NoNoticeCardModel } from "./legal-findings-presenter.js";
import { technicalFindingCardId } from "./technical-finding-card-id.js";
import { selectTechnicalFindings } from "./technical-findings-presenter.js";

export const TOP_FINDINGS_LIMIT = 3;

const SEVERITY_RANK: Readonly<Record<ReportFinding["severity"], number>> = { critical: 0, grave: 1, moderate: 2, low: 3 };

export type TopFindingModel = {
  findingId: string;
  level: "legal-proven" | "measured-fact";
  heading: string;
  /** Descripción aprobada íntegra, sin el bloque jurídico común. */
  descriptionParagraphs: string[];
  severityLabel: string;
  certaintyLabel: string;
  phaseLabel: string;
  observedAt: string | null;
  sourceTitles: string[];
  noNotice: NoNoticeCardModel | null;
  /** Título de la tarjeta del mismo hallazgo en el detalle. */
  cardId: string;
};

export type TopFindingsModel = { items: TopFindingModel[] };

/** Severidad del informe; a igualdad, legales primero. `sort` estable: el resto conserva el orden del informe. */
function compareImportance(left: ReportFinding, right: ReportFinding): number {
  return SEVERITY_RANK[left.severity] - SEVERITY_RANK[right.severity]
    || Number(right.classification === "legal") - Number(left.classification === "legal");
}

/** Los hallazgos acreditados más importantes (spec de UI 6.3). Los candidatos no entran; sin acreditados, `null`. */
export function selectTopFindings(report: PublicAuditReport): TopFindingsModel | null {
  const top = report.findings.filter(({ status }) => status === "accredited").sort(compareImportance).slice(0, TOP_FINDINGS_LIMIT);
  if (top.length === 0) return null;
  const legal = selectLegalFindings(report)?.cards ?? [];
  const technical = selectTechnicalFindings(report)?.findings ?? [];
  return {
    items: top.map((finding): TopFindingModel => {
      const legalCard = legal.find(({ findingId }) => findingId === finding.findingId);
      if (legalCard !== undefined) {
        const { findingId, heading, descriptionParagraphs, severityLabel, certaintyLabel, phaseLabel, observedAt, sourceTitles, noNotice } = legalCard;
        return {
          findingId, level: "legal-proven", heading, descriptionParagraphs, severityLabel, certaintyLabel, phaseLabel,
          observedAt, sourceTitles, noNotice, cardId: legalFindingCardId(findingId),
        };
      }
      const fact = technical.find(({ findingId }) => findingId === finding.findingId);
      if (fact === undefined) throw new Error(`Hallazgo acreditado sin tarjeta en el informe: ${finding.findingId}.`);
      return {
        findingId: fact.findingId, level: "measured-fact", heading: fact.title, descriptionParagraphs: fact.description.split("\n\n"),
        severityLabel: fact.severityLabel, certaintyLabel: fact.certaintyLabel, phaseLabel: fact.phaseLabel,
        observedAt: findingObservedAt(report, finding), sourceTitles: fact.sourceTitles, noNotice: null,
        cardId: technicalFindingCardId(fact.findingId),
      };
    }),
  };
}
