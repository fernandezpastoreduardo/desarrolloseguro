import type { MouseEvent } from "react";
import { PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT } from "@desarrolloseguro/core/public-audit-v2-failure-category";
import { Pictogram } from "../ui/pictogram.js";
import { buildReportHref } from "../public-audit-v2-routes.js";
import { describeQueueAhead, PROGRESS_FAILED_PLAIN_COPY, PROGRESS_QUEUE_COPY, PROGRESS_RUNNING_PANEL_COPY } from "./progress-copy.js";
import { findCurrentStep, findLastCompletedStep, type ProgressView } from "./progress-presenter.js";
import { STAGE_PICTOGRAMS } from "./progress-visuals.js";
import "./stage-now.scss";

/** Clic principal sin modificadores: abre el informe sin recargar y cancela la espera; el resto sigue el enlace. */
function openInPlace(event: MouseEvent<HTMLAnchorElement>, onOpenReport: (() => void) | undefined): void {
  if (!onOpenReport || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  onOpenReport();
}

/** Tarjeta «Qué estamos comprobando»: explica en llano el paso actual o el estado final. */
export function StageNow({ view, onOpenReport }: { view: ProgressView; onOpenReport?: () => void }) {
  const step = findCurrentStep(view.steps);
  if (view.state === "failed") {
    // El texto genérico dice que la causa no se pudo determinar: no es una causa que anunciar.
    const causeShown = view.failure !== null && view.failure.cause !== PUBLIC_AUDIT_V2_FAILURE_UNKNOWN_CAUSE_TEXT;
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow">No se pudo terminar</p>
        <h2>El análisis se detuvo</h2>
        <Pictogram name="error" className="ds-stage-now__picture" />
        <p>{causeShown ? PROGRESS_FAILED_PLAIN_COPY.withCause : PROGRESS_FAILED_PLAIN_COPY.withoutCause}</p>
        {view.failure !== null && <p>{view.failure.cause}</p>}
        {view.failure?.commonPhrase != null && <p>{view.failure.commonPhrase}</p>}
        {view.failure !== null && <p>{view.failure.noReport}</p>}
      </div>
    );
  }
  if (view.openReport !== null) {
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow">Terminado</p>
        <h2>Informe listo</h2>
        <Pictogram name="report" className="ds-stage-now__picture" />
        <p>Ya puedes abrir el informe.</p>
        <a className="ds-stage-now__action" href={buildReportHref(view.openReport.reportId, view.hostname)} onClick={(event) => openInPlace(event, onOpenReport)}>Abrir el informe</a>
      </div>
    );
  }
  if (step !== null) {
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow">Qué estamos comprobando</p>
        <h2>{step.name}</h2>
        <Pictogram name={STAGE_PICTOGRAMS[step.stage]} className="ds-stage-now__picture" />
        <p>{step.working}</p>
      </div>
    );
  }
  if (view.state === "queued") {
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow">En cola</p>
        <h2>Esperando turno</h2>
        {/* El número va justo bajo el título: es lo que se busca, y en un móvil pequeño debe verse sin desplazarse. */}
        {describeQueueAhead(view.queueAhead) !== null && <p className="ds-stage-now__queue"><strong>{describeQueueAhead(view.queueAhead)}</strong></p>}
        <Pictogram name="assemble" className="ds-stage-now__picture" />
        <p>{PROGRESS_QUEUE_COPY.waiting}</p>
      </div>
    );
  }
  if (view.state === "running") return <RunningBetweenSteps view={view} />;
  // Terminado sin informe: panel sin texto propio, copy de P-1 aprobado por el usuario, modal 2026-12-22.
  return (
    <div className="ds-stage-now">
      <p className="ds-stage-now__eyebrow">Terminado</p>
      <h2>{view.stateLabel}</h2>
      <Pictogram name="report" className="ds-stage-now__picture" />
    </div>
  );
}

/** Trabajo en marcha sin fase en curso: la última fase terminó y la siguiente aún no se ha publicado. */
function RunningBetweenSteps({ view }: { view: ProgressView }) {
  const done = findLastCompletedStep(view);
  const copy = PROGRESS_RUNNING_PANEL_COPY;
  return (
    <div className="ds-stage-now">
      <p className="ds-stage-now__eyebrow">{copy.eyebrow}</p>
      <h2>{done === null ? copy.starting.title : done.name}</h2>
      <Pictogram name={done === null ? "assemble" : STAGE_PICTOGRAMS[done.stage]} className="ds-stage-now__picture" />
      <p>{done === null ? copy.starting.text : copy.phaseDone}</p>
      {/* Único movimiento de la transición (P-4): decorativo, el texto ya informa y no hay aria-live nuevo. */}
      <span className="ds-stage-now__transition" aria-hidden="true"><i /></span>
    </div>
  );
}
