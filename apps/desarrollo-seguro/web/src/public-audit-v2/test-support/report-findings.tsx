import { PublicAuditReportFindingsSection } from "../report/public-audit-report-findings-section.js";
import { PublicAuditReportLegalLead } from "../report/public-audit-report-legal-lead.js";
import { PendingFindingsBlock } from "../report/blocks/pending-findings-block.js";
import { selectTopicPendingFindings } from "../report/findings-topics.js";
import type { PublicAuditReport } from "../report/report-block.js";

/** Todos los apartados de hallazgos en su orden de lectura: los jurídicos del resumen, los demás y los de las vistas de tema. */
export function ReportFindings({ report }: { report: PublicAuditReport }) {
  const topics = (["cookies", "conexiones"] as const).map((view) => ({ view, model: selectTopicPendingFindings(report, view) }));
  return (
    <>
      <PublicAuditReportLegalLead report={report} />
      <PublicAuditReportFindingsSection report={report} />
      {topics.map(({ view, model }) => model ? <PendingFindingsBlock key={view} model={model} /> : null)}
    </>
  );
}
