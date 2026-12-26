import { renderLeadBlocks, renderViewBlocks } from "./report-block-registry.js";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";
import { useReportView } from "./views/use-report-view.js";

/** Informe pintado de una vez. La aplicación usa la variante diferida (`deferred-report-blocks.tsx`). */
export function ReportView({ report }: { report: PublicAuditReport }) {
  const view = useReportView();
  return (
    <ReportLayout report={report} view={view} lead={view === "summary" ? renderLeadBlocks(report) : null}>
      {renderViewBlocks(report, view)}
    </ReportLayout>
  );
}
