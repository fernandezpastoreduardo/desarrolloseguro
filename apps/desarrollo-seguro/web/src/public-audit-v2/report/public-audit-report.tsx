import { ParsedReport } from "./parsed-report.js";
import { ReportView } from "./report-view.js";

export function PublicAuditReportView({ report }: { report: unknown }) {
  return <ParsedReport input={report} View={ReportView} />;
}
