import type { ReactNode } from "react";
import type { PublicAuditReport } from "./report-block.js";
import { VerdictBlock } from "./blocks/verdict-block.js";
import { selectVerdict } from "./blocks/verdict-presenter.js";
import "./public-audit-report.scss";

/**
 * Cuerpo del informe. La cabecera y el pie del sitio los aporta la página; aquí solo van el veredicto
 * (con el único `h1`) y los bloques, sin anclas internas (D-UI-4). `busy`: aún faltan bloques por pintar.
 */
export function ReportLayout({ report, busy = false, lead = null, leadPending = false, children }: {
  report: PublicAuditReport;
  busy?: boolean;
  /** Hallazgos jurídicos y normativa, dentro del resumen y después de la nota. */
  lead?: ReactNode;
  /** Falta cargar `lead`: se reserva su sitio para que lo de debajo no salte. */
  leadPending?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ds-audit-report">
      <main className="ds-audit-report__main" aria-label="Informe público de auditoría">
        <VerdictBlock model={selectVerdict(report)} lead={lead} leadPending={leadPending} />
        <div className="ds-audit-report__columns" aria-busy={busy ? true : undefined}>
          {children}
        </div>
      </main>
    </div>
  );
}
