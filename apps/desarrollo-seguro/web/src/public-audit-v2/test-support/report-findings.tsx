import { PublicAuditReportFindingsSection } from "../report/public-audit-report-findings-section.js";
import { PublicAuditReportLegalLead } from "../report/public-audit-report-legal-lead.js";
import { PendingFindingsBlock } from "../report/blocks/pending-findings-block.js";
import { selectTopicPendingFindings } from "../report/findings-topics.js";
import type { PublicAuditReport } from "../report/report-block.js";

/** Todos los apartados de hallazgos en su orden de lectura: los jurídicos del resumen, los demás y los de «Cookies y aviso». */
export function ReportFindings({ report }: { report: PublicAuditReport }) {
  const cookies = selectTopicPendingFindings(report, "cookies");
  return (
    <>
      <PublicAuditReportLegalLead report={report} />
      <PublicAuditReportFindingsSection report={report} />
      {cookies ? <PendingFindingsBlock model={cookies} /> : null}
    </>
  );
}
