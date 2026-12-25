import { Pictogram } from "../ui/pictogram.js";
import { presentProgress } from "./progress-presenter.js";
import { StageTrack } from "./stage-track.js";

const PLACEHOLDER_STEPS = presentProgress({
  jobId: "00000000-0000-4000-8000-000000000000", hostname: "", state: "queued", queuedAt: "1970-01-01T00:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null, queueAhead: null,
}, new Date(0)).steps;

/**
 * Esqueleto de la primera consulta: ocupa el mismo espacio que la vista final para que el contenido no se desplace
 * cuando llega la respuesta. No afirma ningún estado del análisis.
 */
export function ProgressSkeleton({ hostname }: { hostname: string }) {
  return (
    <>
      <header className="ds-progress__head">
        <div>
          <p className="ds-progress__eyebrow">Análisis</p>
          <h1 id="ds-audit-v2-heading">{hostname}</h1>
          <p className="ds-progress__state" data-tone="neutral">Comprobando</p>
        </div>
      </header>
      <div className="ds-progress__screen" role="group" aria-label="Pasos del análisis">
        <div className="ds-progress__bar" aria-hidden="true"><i /><i /><i /><span>/app/v2/?audit-job=…&amp;audit-host={hostname}</span></div>
        <div className="ds-progress__layout">
          <StageTrack steps={PLACEHOLDER_STEPS} motion={{ kind: "none" }} />
          <div className="ds-stage-now" role="status" aria-live="polite">
            <p className="ds-stage-now__eyebrow">Un momento</p>
            <h2>Comprobando el estado del análisis</h2>
            <Pictogram name="assemble" className="ds-stage-now__picture" />
            <p>Consultamos en qué paso va.</p>
          </div>
        </div>
      </div>
    </>
  );
}
