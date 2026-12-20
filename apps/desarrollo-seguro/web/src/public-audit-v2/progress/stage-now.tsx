import { Pictogram } from "../ui/pictogram.js";
import { buildReportHref } from "../public-audit-v2-routes.js";
import { findCurrentStep, type ProgressView } from "./progress-presenter.js";
import { STAGE_PICTOGRAMS } from "./progress-visuals.js";
import "./stage-now.scss";

/** Tarjeta «Qué estamos comprobando»: explica en llano el paso actual o el estado final. */
export function StageNow({ view }: { view: ProgressView }) {
  const step = findCurrentStep(view.steps);
  if (view.state === "failed") {
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow">No se pudo terminar</p>
        <h2>El análisis se detuvo</h2>
        <Pictogram name="error" tone="bad" className="ds-stage-now__picture" />
        <p>De este análisis no hay informe.</p>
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
        <a className="ds-stage-now__action" href={buildReportHref(view.openReport.reportId, view.hostname)}>Abrir el informe</a>
      </div>
    );
  }
  if (step !== null) {
    return (
      <div className="ds-stage-now">
        <p className="ds-stage-now__eyebrow"><span className="ds-stage-now__pulse" aria-hidden="true" />Qué estamos comprobando</p>
        <h2>{step.name}</h2>
        <Pictogram name={STAGE_PICTOGRAMS[step.stage]} className="ds-stage-now__picture" />
        <p>{step.working}</p>
      </div>
    );
  }
  return (
    <div className="ds-stage-now">
      <p className="ds-stage-now__eyebrow">En cola</p>
      <h2>Esperando turno</h2>
      <Pictogram name="assemble" className="ds-stage-now__picture" />
      <p>Hay otros análisis delante. Empezará solo; esta página sigue comprobando.</p>
    </div>
  );
}
