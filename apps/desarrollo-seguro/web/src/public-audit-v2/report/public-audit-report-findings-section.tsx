import type { PublicAuditReport } from "./report-block.js";
import { PendingFindingsBlock } from "./blocks/pending-findings-block.js";
import { selectPendingFindings } from "./blocks/pending-findings-presenter.js";
import { ScoreBasisDetails } from "./blocks/score-basis-details.js";
import { selectScoreBasis } from "./blocks/score-basis-presenter.js";
import { InconclusiveBeforeChoiceBlock } from "./blocks/inconclusive-before-choice-block.js";
import { hasInconclusiveBeforeChoice, withoutInconclusiveBeforeChoice } from "./blocks/inconclusive-before-choice.js";
import { TechnicalFindingsDetails } from "./blocks/technical-findings-details.js";
import { selectTechnicalFindings } from "./blocks/technical-findings-presenter.js";
import "./blocks/findings-section.scss";

/**
 * Resto de los hallazgos, tras el resumen: lo que queda «No concluyente», lo pendiente de confirmar y las pistas, y el
 * detalle técnico cerrado. Los jurídicos acreditados van arriba (`public-audit-report-legal-lead.tsx`).
 */
export function PublicAuditReportFindingsSection({ report }: { report: PublicAuditReport }) {
  const inconclusive = hasInconclusiveBeforeChoice(report);
  const presented = withoutInconclusiveBeforeChoice(report);
  const pending = selectPendingFindings(presented);
  const technical = selectTechnicalFindings(presented);
  // Las penalizaciones de la rúbrica formarían la cifra que este informe ya no muestra.
  const scoreBasis = inconclusive ? null : selectScoreBasis(report);
  return (
    <>
      {inconclusive ? <InconclusiveBeforeChoiceBlock /> : null}
      {pending ? <PendingFindingsBlock model={pending} /> : null}
      <div className="ds-findings-details">
        {technical ? <TechnicalFindingsDetails model={technical} /> : null}
        {scoreBasis ? <ScoreBasisDetails model={scoreBasis} /> : null}
      </div>
    </>
  );
}
