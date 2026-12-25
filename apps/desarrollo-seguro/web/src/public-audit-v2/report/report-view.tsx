import { renderReportBlocks } from "./report-block-registry.js";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

/** Informe completo pintado de una vez. La aplicación usa la variante diferida (`deferred-report-blocks.tsx`). */
export function ReportView({ report, rectifications }: { report: PublicAuditReport; rectifications?: readonly PublicAuditV2Rectification[] }) {
  return <ReportLayout report={report} rectifications={rectifications}>{renderReportBlocks(report)}</ReportLayout>;
}
