// Punto de entrada del paquete del informe: lo que solo hace falta cuando se muestra un informe
// (la vista y el validador del contrato público). Las demás vistas V2 no lo descargan al arrancar.
// Los bloques bajo el veredicto van en otro paquete, que se pide tras el primer pintado.
import { createElement } from "react";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";
import { DeferredReportBlocks } from "./deferred-report-blocks.js";
import { ParsedReport } from "./parsed-report.js";

export function PublicAuditReportView({ report, rectifications }: { report: unknown; rectifications?: readonly PublicAuditV2Rectification[] }) {
  return createElement(ParsedReport, { input: report, View: DeferredReportBlocks, rectifications });
}
export { parsePublicAuditPublicReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
