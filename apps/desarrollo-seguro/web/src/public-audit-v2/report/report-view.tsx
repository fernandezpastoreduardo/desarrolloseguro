import { renderReportBlocks } from "./report-block-registry.js";
import type { PublicAuditReport } from "./report-block.js";
import { VerdictBlock } from "./blocks/verdict-block.js";
import { selectVerdict } from "./blocks/verdict-presenter.js";
import { TopFindingsBlock } from "./blocks/top-findings-block.js";
import { selectTopFindings } from "./blocks/top-findings-presenter.js";
import "./public-audit-report.scss";

/**
 * Cuerpo del informe. La cabecera y el pie del sitio los aporta la página; aquí solo van el veredicto
 * (con el único `h1`) y los bloques, sin anclas internas (D-UI-4).
 */
export function ReportView({ report }: { report: PublicAuditReport }) {
  const topFindings = selectTopFindings(report);
  return (
    <div className="ds-audit-report">
      <main className="ds-audit-report__main" aria-label="Informe público de auditoría">
        <VerdictBlock model={selectVerdict(report)} />
        {topFindings && <TopFindingsBlock model={topFindings} />}
        <div className="ds-audit-report__columns">
          {renderReportBlocks(report)}
        </div>
      </main>
    </div>
  );
}
