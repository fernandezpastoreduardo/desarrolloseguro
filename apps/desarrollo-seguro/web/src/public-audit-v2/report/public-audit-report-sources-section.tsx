import { SourcesBlock } from "./blocks/sources-block.js";
import { selectSources } from "./blocks/sources-model.js";
import type { PublicAuditReport } from "./report-block.js";

export function PublicAuditReportSourcesSection({ report }: { report: PublicAuditReport }) {
  return <SourcesBlock model={selectSources(report)} />;
}
