import { buildHistoryHref, PUBLIC_AUDIT_V2_ROUTE } from "../public-audit-v2-routes.js";
import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { findCurrentStep, type ProgressView } from "./progress-presenter.js";
import "./progress-notice.scss";

const FALLBACK_FAILURE = "No se pudo terminar el análisis.";

/** Aviso bajo la pantalla: paso incompleto o no disponible, seguimiento detenido o análisis fallido. */
export function ProgressNotice({ view, tracking, onResume }: { view: ProgressView; tracking: PublicAuditV2Tracking; onResume: () => void }) {
  if (view.state === "failed") {
    return (
      <div className="ds-progress-notice ds-progress-notice--fail">
        <p><strong>{view.failureReason ?? FALLBACK_FAILURE}</strong></p>
        <p>Puedes volver a solicitar el análisis o consultar el historial.</p>
        <div className="ds-progress-notice__actions">
          <a className="ds-progress-notice__button" href={PUBLIC_AUDIT_V2_ROUTE}>Solicitar de nuevo</a>
          <a href={buildHistoryHref(view.hostname)}>Consultar historial</a>
        </div>
      </div>
    );
  }
  if (tracking === "stopped") {
    return (
      <div className="ds-progress-notice ds-progress-notice--warn">
        <p><strong>Se detuvo el seguimiento automático. El análisis puede seguir en marcha.</strong></p>
        <div className="ds-progress-notice__actions">
          <button className="ds-progress-notice__button" type="button" onClick={onResume}>Seguir comprobando</button>
        </div>
      </div>
    );
  }
  const step = findCurrentStep(view.steps);
  if (step?.status === "partial") {
    return (
      <div className="ds-progress-notice ds-progress-notice--warn">
        <p><strong>El paso «{step.name}» ha comprobado solo una parte. Seguimos con los siguientes y lo indicaremos en el informe.</strong></p>
      </div>
    );
  }
  if (step?.status === "unavailable") {
    return (
      <div className="ds-progress-notice ds-progress-notice--warn">
        <p><strong>El paso «{step.name}» no está disponible ahora. El informe lo indicará como no comprobado.</strong></p>
      </div>
    );
  }
  return null;
}
