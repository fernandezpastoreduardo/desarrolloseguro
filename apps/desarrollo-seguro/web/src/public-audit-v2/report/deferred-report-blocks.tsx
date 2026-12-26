import { useEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";
import { hasLegalLead } from "./has-legal-lead.js";
import { useReportView } from "./views/use-report-view.js";
import type { ReportViewId } from "./views/report-views.js";

type BlocksModule = {
  renderLeadBlocks(report: PublicAuditReport): ReactElement[];
  renderViewBlocks(report: PublicAuditReport, view: ReportViewId): ReactElement[];
};
const loadBlocksModule = (): Promise<BlocksModule> => import("./report-block-registry.js");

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
 * al final, así que nada de lo ya pintado se mueve. Una vez revelado el informe, cambiar de vista pinta de golpe: así
 * «Atrás» encuentra el contenido y el navegador puede recuperar la posición.
 */
export function DeferredReportBlocks({ report, load = loadBlocksModule }: { report: PublicAuditReport; load?: () => Promise<BlocksModule> }) {
  const view = useReportView();
  const [state, setState] = useState<{ module: BlocksModule | null; failed: boolean }>({ module: null, failed: false });
  const [reveal, setReveal] = useState({ shown: 1, done: false });
  const { module, failed } = state;
  const elements = useMemo(() => module === null ? null : {
    lead: view === "summary" ? module.renderLeadBlocks(report) : [],
    blocks: module.renderViewBlocks(report, view),
  }, [module, report, view]);
  const total = elements === null ? 0 : elements.lead.length + elements.blocks.length;
  const shown = reveal.done ? total : reveal.shown;
  const busy = !failed && (elements === null || shown < total);

  useEffect(() => {
    let active = true;
    setState({ module: null, failed: false });
    setReveal({ shown: 1, done: false });
    const cancel = afterNextPaint(() => {
      load()
        .then((loaded) => { if (active) setState({ module: loaded, failed: false }); })
        .catch(() => { if (active) setState({ module: null, failed: true }); });
    });
    return () => { active = false; cancel(); };
  }, [report, load]);

  useEffect(() => {
    if (elements === null || reveal.done) return undefined;
    if (reveal.shown >= total) {
      setReveal({ shown: total, done: true });
      return undefined;
    }
    const timer = window.setTimeout(() => setReveal({ shown: reveal.shown + 1, done: false }), 0);
    return () => window.clearTimeout(timer);
  }, [elements, total, reveal]);

  return (
    <ReportLayout report={report} view={view} busy={busy} lead={elements?.lead.slice(0, shown)}
      leadPending={view === "summary" && elements === null && !failed && hasLegalLead(report)}>
      {elements?.blocks.slice(0, Math.max(0, shown - elements.lead.length))}
      {failed && (
        <div className="ds-audit-report__pending" role="alert">
          <p>No se pudo cargar el resto del informe.</p>
          <a href={window.location.href}>Volver a cargar el informe</a>
        </div>
      )}
    </ReportLayout>
  );
}
