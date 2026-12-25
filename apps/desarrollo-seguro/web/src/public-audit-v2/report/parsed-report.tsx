import { useMemo } from "react";
import type { ComponentType } from "react";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";
import type { PublicAuditReport } from "./report-block.js";

/** Valida la respuesta contra el contrato público antes de pintar nada; si no coincide, lo dice. */
export function ParsedReport({ input, View }: { input: unknown; View: ComponentType<{ report: PublicAuditReport }> }) {
  // La identidad del informe validado se conserva entre repintados: la vista diferida depende de ella.
  const report = useMemo(() => {
    try {
      return parsePublicAuditReportResponse(input);
    } catch {
      return null;
    }
  }, [input]);

  if (report === null) {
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

  return <View report={report} />;
}
