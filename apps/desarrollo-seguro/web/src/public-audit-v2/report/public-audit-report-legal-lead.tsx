import type { PublicAuditReport } from "./report-block.js";
import { LegalFindingsBlock } from "./blocks/legal-findings-block.js";
import { selectLegalFindings } from "./blocks/legal-findings-presenter.js";
import { LegalProcedureBlock } from "./blocks/legal-procedure-block.js";
import { selectLegalProcedure } from "./blocks/legal-procedure-presenter.js";
import { withoutInconclusiveBeforeChoice } from "./blocks/inconclusive-before-choice.js";

/** Hallazgos jurídicos acreditados y «Normativa y procedimiento»: van justo después de la nota, sin plegar. */
export function PublicAuditReportLegalLead({ report }: { report: PublicAuditReport }) {
  const presented = withoutInconclusiveBeforeChoice(report);
  const legal = selectLegalFindings(presented);
  const procedure = selectLegalProcedure(presented);
  return (
    <>
      {legal ? <LegalFindingsBlock model={legal} /> : null}
      {procedure ? <LegalProcedureBlock model={procedure} /> : null}
    </>
  );
}
