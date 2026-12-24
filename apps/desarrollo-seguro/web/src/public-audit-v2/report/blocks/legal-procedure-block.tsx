import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { LEGAL_PROCEDURE_COPY } from "../../copy/legal-findings-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { LegalReportCommonBlock } from "../public-audit-report-legal-common-block.js";

/** Bloque común literal (frases aprobadas del abogado, organismo y rectificación). Aparece una sola vez y no se pliega. */
export function LegalProcedureBlock({ model }: { model: PublicAuditReport }) {
  return (
    <ReportBlock
      id="legal-procedure"
      eyebrow={LEGAL_PROCEDURE_COPY.eyebrow}
      title={LEGAL_PROCEDURE_COPY.title}
      pictogram={<Pictogram name="shield" />}
    >
      <LegalReportCommonBlock report={model} />
    </ReportBlock>
  );
}
