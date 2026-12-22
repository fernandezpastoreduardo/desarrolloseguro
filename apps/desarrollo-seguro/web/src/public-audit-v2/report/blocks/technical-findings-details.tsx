import { TECHNICAL_FINDINGS_SUMMARY } from "../../copy/legal-findings-copy.js";
import { FactCard } from "../../ui/fact-card.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { FINDING_SEVERITY_LABEL } from "../public-audit-report-copy.js";
import { SourceReferences } from "./source-references.js";
import { technicalFindingCardId } from "./technical-finding-card-id.js";
import type { TechnicalFindingsModel } from "./technical-findings-presenter.js";

/** Hechos acreditados que no son legales, en detalle técnico cerrado (D-UI-8). Nunca contiene un incumplimiento legal. */
export function TechnicalFindingsDetails({ model }: { model: TechnicalFindingsModel }) {
  return (
    <TechnicalDetails summary={`${TECHNICAL_FINDINGS_SUMMARY} (${model.findings.length})`} level="measured-fact">
      {model.findings.map((finding) => (
        <FactCard key={finding.findingId} id={technicalFindingCardId(finding.findingId)} level="measured-fact" heading={finding.title} phase={finding.phaseLabel}>
          <p className="ds-fact__text">{finding.description}</p>
          <dl className="ds-fact__meta">
            <div><dt>{FINDING_SEVERITY_LABEL}</dt><dd>{finding.severityLabel}</dd></div>
            <div><dt>Certeza</dt><dd>{finding.certaintyLabel}</dd></div>
            <div><dt>Fase</dt><dd>{finding.phaseLabel}</dd></div>
          </dl>
          <SourceReferences titles={finding.sourceTitles} />
        </FactCard>
      ))}
    </TechnicalDetails>
  );
}
