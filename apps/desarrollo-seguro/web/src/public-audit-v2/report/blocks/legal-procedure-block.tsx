import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { LEGAL_PROCEDURE_COPY, LEGAL_SCOPE_PARAGRAPHS } from "../../copy/legal-findings-copy.js";
import { NO_NOTICE_DISCLAIMER_HEADING, NO_NOTICE_FINDING_CODE, NO_NOTICE_SPECIFIC_DISCLAIMER } from "../../copy/no-notice-copy.js";
import type { PublicAuditReport } from "../report-block.js";
import { LegalReportCommonBlock } from "../public-audit-report-legal-common-block.js";

/**
 * «Alcance jurídico y metodología» (dictamen 41, p.2): bloque común literal (calificación prudente, aplicabilidad y
 * rectificación), alcance que no va en la tarjeta y, con ausencia de aviso, su descargo específico. No se pliega.
 */
export function LegalProcedureBlock({ model }: { model: PublicAuditReport }) {
  return (
    <ReportBlock
      id="legal-procedure"
      eyebrow={LEGAL_PROCEDURE_COPY.eyebrow}
      title={LEGAL_PROCEDURE_COPY.title}
      pictogram={<Pictogram name="shield" />}
    >
      {(model.legalConsequences?.length ?? 0) > 0 ? <LegalReportCommonBlock report={model} /> : null}
      <div className="ds-audit-report__legal-provision">
        {LEGAL_SCOPE_PARAGRAPHS.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {hasNoNoticeFinding(model) ? (
        <div className="ds-audit-report__legal-provision">
          <p><b>{NO_NOTICE_DISCLAIMER_HEADING}</b></p>
          {NO_NOTICE_SPECIFIC_DISCLAIMER.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
        </div>
      ) : null}
    </ReportBlock>
  );
}

function hasNoNoticeFinding(report: PublicAuditReport): boolean {
  return report.findings.some(({ findingCode, status }) => findingCode === NO_NOTICE_FINDING_CODE && status === "accredited");
}
