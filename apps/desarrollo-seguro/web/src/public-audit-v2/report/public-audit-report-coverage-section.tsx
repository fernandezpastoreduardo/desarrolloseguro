import { CoverageBlock } from "./blocks/coverage-block.js";
import { selectCoverage } from "./blocks/coverage-model.js";
import type { PublicAuditReport } from "./report-block.js";

export function PublicAuditReportCoverageSection({ report }: { report: PublicAuditReport }) {
  return <CoverageBlock model={selectCoverage(report)} />;
}
