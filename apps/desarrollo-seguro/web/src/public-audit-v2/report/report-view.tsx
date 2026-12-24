import { renderReportBlocks } from "./report-block-registry.js";
import type { PublicAuditReport } from "./report-block.js";
import { VerdictBlock } from "./blocks/verdict-block.js";
import { selectVerdict } from "./blocks/verdict-presenter.js";
import { RectificationNotice } from "./public-audit-report-rectification-notice.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";
import "./public-audit-report.scss";

/**
 * Cuerpo del informe. La cabecera y el pie del sitio los aporta la página; aquí solo van el veredicto
 * (con el único `h1`) y los bloques, sin anclas internas (D-UI-4).
 */
export function ReportView({ report, rectifications }: { report: PublicAuditReport; rectifications?: readonly PublicAuditV2Rectification[] }) {
  return (
    <div className="ds-audit-report">
      <main className="ds-audit-report__main" aria-label="Informe público de auditoría">
        {rectifications && <RectificationNotice rectifications={rectifications} />}
        <VerdictBlock model={selectVerdict(report)} />
        <div className="ds-audit-report__columns">
          {renderReportBlocks(report)}
        </div>
      </main>
    </div>
  );
}
