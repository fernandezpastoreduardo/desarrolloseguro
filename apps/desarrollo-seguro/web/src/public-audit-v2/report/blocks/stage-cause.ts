import type { PublicAuditReport } from "../report-block.js";

export const ASSISTED_ANALYSIS_NOT_AVAILABLE = "assisted_analysis_not_available";

/** El análisis asistido omitido no forma parte de esta versión, sea cual sea la causa que guardara un informe antiguo. */
export function isAssistedAnalysisSkipped(stage: PublicAuditReport["timeline"][number]): boolean {
  return stage.stage === "luna_analysis" && stage.state === "skipped";
}

export function stageCauseCode(stage: PublicAuditReport["timeline"][number]): string | undefined {
  return isAssistedAnalysisSkipped(stage) ? ASSISTED_ANALYSIS_NOT_AVAILABLE : stage.causeCode;
}
