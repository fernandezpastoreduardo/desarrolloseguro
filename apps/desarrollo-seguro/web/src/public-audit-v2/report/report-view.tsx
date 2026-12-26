import { renderLeadBlocks, renderReportBlocks } from "./report-block-registry.js";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";

/** Informe completo pintado de una vez. La aplicación usa la variante diferida (`deferred-report-blocks.tsx`). */
export function ReportView({ report }: { report: PublicAuditReport }) {
  return <ReportLayout report={report} lead={renderLeadBlocks(report)}>{renderReportBlocks(report)}</ReportLayout>;
}
