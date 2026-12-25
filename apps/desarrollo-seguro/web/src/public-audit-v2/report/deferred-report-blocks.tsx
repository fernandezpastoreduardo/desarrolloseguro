import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { PublicAuditReport } from "./report-block.js";
import { ReportLayout } from "./report-layout.js";
import type { PublicAuditV2Rectification } from "../public-audit-v2-rectification.js";

type BlocksModule = { renderReportBlocks(report: PublicAuditReport): ReactElement[] };
const loadBlocksModule = (): Promise<BlocksModule> => import("./report-block-registry.js");

type BlocksState = { elements: ReactElement[] | null; shown: number; failed: boolean };
const PENDING: BlocksState = { elements: null, shown: 0, failed: false };

/**
 * Ejecuta la tarea cuando lo recién montado ya se ha pintado: el primer fotograma lo incluye y el segundo confirma que
 * se presentó. Con un solo fotograma la petición salía antes del pintado y contaba para el LCP. Devuelve la cancelación.
 */
function afterNextPaint(task: () => void): () => void {
  let timer = 0;
  let frame = 0;
  const schedule = () => { timer = window.setTimeout(task, 0); };
  // Una pestaña oculta no pinta: no hay nada a lo que esperar.
  if (document.visibilityState === "hidden") schedule();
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
export function DeferredReportBlocks({ report, rectifications, load = loadBlocksModule }: { report: PublicAuditReport; rectifications?: readonly PublicAuditV2Rectification[]; load?: () => Promise<BlocksModule> }) {
  const [state, setState] = useState(PENDING);
  const { elements, shown, failed } = state;
  const busy = !failed && (elements === null || shown < elements.length);

  useEffect(() => {
    let active = true;
    setState(PENDING);
    const cancel = afterNextPaint(() => {
      load()
        .then(({ renderReportBlocks }) => {
          if (active) setState({ elements: renderReportBlocks(report), shown: 1, failed: false });
        })
        .catch(() => {
          if (active) setState({ ...PENDING, failed: true });
        });
    });
    return () => { active = false; cancel(); };
  }, [report, load]);

  useEffect(() => {
    if (elements === null || shown >= elements.length) return undefined;
    const timer = window.setTimeout(() => setState({ elements, shown: shown + 1, failed: false }), 0);
    return () => window.clearTimeout(timer);
  }, [elements, shown]);

  return (
    <ReportLayout report={report} busy={busy} rectifications={rectifications}>
      {elements?.slice(0, shown)}
      {failed && (
        <div className="ds-audit-report__pending" role="alert">
          <p>No se pudo cargar el resto del informe.</p>
          <a href={window.location.href}>Volver a cargar el informe</a>
        </div>
      )}
    </ReportLayout>
  );
}
