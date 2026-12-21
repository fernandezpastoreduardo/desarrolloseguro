import { MethodBlock } from "./blocks/method-block.js";
import { selectMethod } from "./blocks/method-model.js";
import type { PublicAuditReport } from "./report-block.js";

export function PublicAuditReportTimeline({ report }: { report: PublicAuditReport }) {
  return <MethodBlock model={selectMethod(report)} />;
}
