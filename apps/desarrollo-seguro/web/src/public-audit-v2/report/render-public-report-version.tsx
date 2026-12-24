import { renderToStaticMarkup } from "react-dom/server";
import { parsePublicAuditV2Rectifications } from "../public-audit-v2-rectification.js";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import { ReportView } from "./report-view.js";

/**
 * Texto público completo de una versión de un informe (veredicto, nota, resultados y avisos), generado con los
 * mismos componentes que lo muestran. Sirve para archivarlo al rectificar. Un dato no válido es un error.
 */
export function renderPublicReportVersion(input: unknown, marks: unknown): string {
  const report = parsePublicAuditReportResponse(input);
  const rectifications = Array.isArray(marks) && marks.length === 0
    ? []
    : parsePublicAuditV2Rectifications(marks, new Set(report.findings.map(({ findingCode }) => findingCode)));
  return renderToStaticMarkup(<ReportView report={report} rectifications={rectifications} />);
}
