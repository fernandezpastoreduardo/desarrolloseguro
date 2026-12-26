import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";
import { hasLegalLead } from "./has-legal-lead.js";

type BlocksModule = {
  renderLeadBlocks(report: PublicAuditReport): ReactElement[];
  renderReportBlocks(report: PublicAuditReport): ReactElement[];
};
const loadBlocksModule = (): Promise<BlocksModule> => import("./report-block-registry.js");

/** Los `leading` primeros elementos van dentro del resumen; el resto, debajo. */
type BlocksState = { elements: ReactElement[] | null; leading: number; shown: number; failed: boolean };
const PENDING: BlocksState = { elements: null, leading: 0, shown: 0, failed: false };

/** La presentación en pantalla llega algo después del segundo fotograma; este margen la deja atrás. */
const PRESENTATION_MARGIN_MS = 100;

/**
 * Ejecuta la tarea cuando lo recién montado ya se ha pintado: dos fotogramas y un margen. Sin el margen, el paquete
 * pedido a veces terminaba antes de que el veredicto se presentara y contaba para el LCP. Devuelve la cancelación.
 */
function afterNextPaint(task: () => void): () => void {
  let timer = 0;
  let frame = 0;
  const schedule = () => { timer = window.setTimeout(task, PRESENTATION_MARGIN_MS); };
  // Una pestaña oculta no pinta: no hay nada a lo que esperar.
  if (document.visibilityState === "hidden") timer = window.setTimeout(task, 0);
  else frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(schedule); });
  return () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
}

/**
 * Veredicto primero y bloques después (lighthouse-laboratory.md): el paquete de los bloques se pide tras el primer
 * pintado y se revelan de uno en uno, en tareas separadas, para no bloquear el hilo principal. Los bloques se añaden
 * al final, así que nada de lo ya pintado se mueve.
 */
export function DeferredReportBlocks({ report, load = loadBlocksModule }: { report: PublicAuditReport; load?: () => Promise<BlocksModule> }) {
  const [state, setState] = useState(PENDING);
  const { elements, leading, shown, failed } = state;
  const busy = !failed && (elements === null || shown < elements.length);

  useEffect(() => {
    let active = true;
    setState(PENDING);
    const cancel = afterNextPaint(() => {
      load()
        .then(({ renderLeadBlocks, renderReportBlocks }) => {
          if (!active) return;
          const lead = renderLeadBlocks(report);
          setState({ elements: [...lead, ...renderReportBlocks(report)], leading: lead.length, shown: 1, failed: false });
        })
        .catch(() => {
          if (active) setState({ ...PENDING, failed: true });
        });
    });
    return () => { active = false; cancel(); };
  }, [report, load]);

  useEffect(() => {
    if (elements === null || shown >= elements.length) return undefined;
    const timer = window.setTimeout(() => setState({ elements, leading, shown: shown + 1, failed: false }), 0);
    return () => window.clearTimeout(timer);
  }, [elements, leading, shown]);

  return (
    <ReportLayout report={report} busy={busy} lead={elements?.slice(0, Math.min(leading, shown))}
      leadPending={elements === null && !failed && hasLegalLead(report)}>
      {elements?.slice(leading, shown)}
      {failed && (
        <div className="ds-audit-report__pending" role="alert">
          <p>No se pudo cargar el resto del informe.</p>
          <a href={window.location.href}>Volver a cargar el informe</a>
        </div>
      )}
    </ReportLayout>
  );
}
