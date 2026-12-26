import { PublicAuditReportFindingsSection } from "../report/public-audit-report-findings-section.js";
import { PublicAuditReportLegalLead } from "../report/public-audit-report-legal-lead.js";
import type { PublicAuditReport } from "../report/report-block.js";

/** Todos los apartados de hallazgos en su orden de lectura: los jurídicos del resumen y los demás. */
export function ReportFindings({ report }: { report: PublicAuditReport }) {
  return (
    <>
      <PublicAuditReportLegalLead report={report} />
      <PublicAuditReportFindingsSection report={report} />
    </>
  );
}
