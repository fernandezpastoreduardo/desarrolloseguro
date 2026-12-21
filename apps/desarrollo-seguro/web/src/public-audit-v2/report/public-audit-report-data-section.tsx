import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { DataFlowsBlock } from "./blocks/data-flows-block.js";

/** Punto de entrada del bloque «Datos y destinatarios» para el registro de bloques. */
export function PublicAuditReportDataSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  return <DataFlowsBlock report={report} />;
}
