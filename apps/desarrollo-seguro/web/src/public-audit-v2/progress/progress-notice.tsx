import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { findCurrentStep, type ProgressView } from "./progress-presenter.js";
import { FailureActions, type FailureActionsProps } from "./failure-actions.js";
import "./progress-notice.scss";

export type ProgressNoticeRetry = Omit<FailureActionsProps, "hostname">;

/** Aviso bajo la pantalla: paso incompleto o no disponible, seguimiento detenido o análisis fallido. */
export function ProgressNotice({ view, tracking, onResume, retry }: { view: ProgressView; tracking: PublicAuditV2Tracking; onResume: () => void; retry: ProgressNoticeRetry }) {
  if (view.state === "failed") {
    return (
      <div className="ds-progress-notice ds-progress-notice--warn">
        <FailureActions hostname={view.hostname} api={retry.api} navigate={retry.navigate} />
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
