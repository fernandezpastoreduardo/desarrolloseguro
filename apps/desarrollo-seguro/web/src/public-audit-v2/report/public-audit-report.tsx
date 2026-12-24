import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import { ReportView } from "./report-view.js";
import type { PublicAuditReport } from "./report-block.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

export function PublicAuditReportView({ report: input, rectifications }: { report: unknown; rectifications?: readonly PublicAuditV2Rectification[] }) {
  let report: PublicAuditReport;
  try {
    report = parsePublicAuditReportResponse(input);
  } catch {
    return (
      <main className="ds-audit-report" aria-label="Informe público de auditoría">
        <div className="ds-audit-report__invalid" role="alert">
          <h1>No se puede mostrar este informe</h1>
          <p>La respuesta no coincide con el contrato público de auditoría. Vuelve a abrir el informe desde su dominio.</p>
          <a href="/desarrollo-seguro/">Volver a Desarrollo Seguro</a>
        </div>
      </main>
    );
  }

  return <ReportView report={report} rectifications={rectifications} />;
}
