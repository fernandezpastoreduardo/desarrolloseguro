import { ParsedReport } from "./parsed-report.js";
import { ReportView } from "./report-view.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

export function PublicAuditReportView({ report, rectifications }: { report: unknown; rectifications?: readonly PublicAuditV2Rectification[] }) {
  return <ParsedReport input={report} View={ReportView} rectifications={rectifications} />;
}
