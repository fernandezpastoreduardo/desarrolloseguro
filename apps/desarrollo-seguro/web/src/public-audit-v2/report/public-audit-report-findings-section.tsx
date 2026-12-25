import type { PublicAuditReport } from "./report-block.js";
import { LegalFindingsBlock } from "./blocks/legal-findings-block.js";
import { selectLegalFindings } from "./blocks/legal-findings-presenter.js";
import { LegalProcedureBlock } from "./blocks/legal-procedure-block.js";
import { selectLegalProcedure } from "./blocks/legal-procedure-presenter.js";
import { PendingFindingsBlock } from "./blocks/pending-findings-block.js";
import { selectPendingFindings } from "./blocks/pending-findings-presenter.js";
import { ScoreBasisDetails } from "./blocks/score-basis-details.js";
import { selectScoreBasis } from "./blocks/score-basis-presenter.js";
import { TechnicalFindingsDetails } from "./blocks/technical-findings-details.js";
import { selectTechnicalFindings } from "./blocks/technical-findings-presenter.js";
import "./blocks/findings-section.scss";

/**
 * Punto de entrada de los hallazgos: pinta, en el orden de lectura de la spec §6.2, los bloques 20 (incumplimientos
 * legales acreditados), 30 (normativa y procedimiento) y 40 (pendiente de confirmar y pistas), y después el detalle
 * técnico cerrado. Un bloque sin datos no se pinta.
 */
export function PublicAuditReportFindingsSection({ report }: { report: PublicAuditReport }) {
  const legal = selectLegalFindings(report);
  const procedure = selectLegalProcedure(report);
  const pending = selectPendingFindings(report);
  const technical = selectTechnicalFindings(report);
  const scoreBasis = selectScoreBasis(report);
  return (
    <>
      {legal ? <LegalFindingsBlock model={legal} /> : null}
      {procedure ? <LegalProcedureBlock model={procedure} /> : null}
      {pending ? <PendingFindingsBlock model={pending} /> : null}
      <div className="ds-findings-details">
        {technical ? <TechnicalFindingsDetails model={technical} /> : null}
        {scoreBasis ? <ScoreBasisDetails model={scoreBasis} /> : null}
      </div>
    </>
  );
}
