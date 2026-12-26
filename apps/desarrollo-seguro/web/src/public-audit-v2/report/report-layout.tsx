import type { ReactNode } from "react";
import type { PublicAuditReport } from "./report-block.js";
import { VerdictBlock } from "./blocks/verdict-block.js";
import { selectVerdict } from "./blocks/verdict-presenter.js";
import { ReportViewHeader } from "./views/report-view-header.js";
import type { ReportViewId } from "./views/report-views.js";
import "./public-audit-report.scss";

/**
 * Cuerpo del informe. La cabecera y el pie del sitio los aporta la página; aquí van el veredicto o la cabecera de la
 * vista (cada uno con el único `h1`) y sus bloques, sin anclas internas (D-UI-4). `busy`: aún faltan bloques por pintar.
 */
export function ReportLayout({ report, view = "summary", busy = false, lead = null, leadPending = false, children }: {
  report: PublicAuditReport;
  view?: ReportViewId;
  busy?: boolean;
  /** Hallazgos jurídicos y normativa, dentro del resumen y después de la nota. */
  lead?: ReactNode;
  /** Falta cargar `lead`: se reserva su sitio para que lo de debajo no salte. */
  leadPending?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ds-audit-report">
      <main className="ds-audit-report__main" aria-label="Informe público de auditoría" data-view={view}>
        {view === "summary"
          ? <VerdictBlock model={selectVerdict(report)} lead={lead} leadPending={leadPending} />
          : <ReportViewHeader view={view} hostname={report.hostname} />}
        <div className="ds-audit-report__columns" aria-busy={busy ? true : undefined}>
          {children}
        </div>
      </main>
    </div>
  );
}
