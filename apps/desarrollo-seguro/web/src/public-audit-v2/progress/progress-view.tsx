import { useState } from "react";
import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { buildProgressAnnouncement } from "./progress-announcement.js";
import { ProgressLegend } from "./progress-legend.js";
import { buildProgressMeta } from "./progress-meta.js";
import { ProgressNotice, type ProgressNoticeRetry } from "./progress-notice.js";
import type { ProgressView } from "./progress-presenter.js";
import { StageNow } from "./stage-now.js";
import { StageTrack } from "./stage-track.js";
import "./progress-view.scss";

type StateTone = "neutral" | "ok" | "warn";

function stateTone(view: ProgressView, tracking: PublicAuditV2Tracking): StateTone {
  if (view.state === "failed" || view.state === "incomplete" || tracking === "stopped") return "warn";
  return view.state === "queued" ? "neutral" : "ok";
}

export type ProgressViewProps = {
  view: ProgressView;
  tracking: PublicAuditV2Tracking;
  onResume: () => void;
  /** Abre el informe en el acto; sin él, el enlace «Abrir el informe» navega por sí solo. */
  onOpenReport?: () => void;
  /** Solo en pruebas: fija la zona horaria de las horas mostradas. */
  timeZone?: string;
  /** Reintento de un análisis fallido: la API de solicitud y la navegación al trabajo nuevo. */
  retry: ProgressNoticeRetry;
  /** Consultas fallidas seguidas; avisa de que no se puede consultar el estado. */
  failedPolls?: number;
};

export function ProgressViewPanel({ view, tracking, onResume, onOpenReport, timeZone, retry, failedPolls }: ProgressViewProps) {
  const running = view.state === "queued" || view.state === "running";
  // El fundido es solo del paso de la cola al análisis: al entrar directamente no se mueve nada más que el paso (P-4).
  const [wasQueued, setWasQueued] = useState(view.state === "queued");
  if (view.state === "queued" && !wasQueued) setWasQueued(true);
  return (
    <>
      <header className="ds-progress__head">
        <div>
          <p className="ds-progress__eyebrow">{running ? "Análisis en curso" : "Análisis"}</p>
          <h1 id="ds-audit-v2-heading">{view.hostname}</h1>
          <p className="ds-progress__state" data-tone={stateTone(view, tracking)}>{view.stateLabel}</p>
        </div>
        <p className="ds-progress__meta">{buildProgressMeta(view, tracking, timeZone)}</p>
      </header>
      <div className="ds-progress__screen" data-queued={view.state === "queued" ? "true" : undefined} role="group" aria-label="Pasos del análisis">
        <div className="ds-progress__bar" aria-hidden="true"><i /><i /><i /><span>/app/v2/?audit-job=…&amp;audit-host={view.hostname}</span></div>
        {/* En cola, «Esperando turno» va antes que los pasos (también en el DOM) y a todo el ancho: es lo que se espera ver. */}
        <div className="ds-progress__layout" data-queued={view.state === "queued" ? "true" : undefined} data-after-queue={wasQueued && view.state !== "queued" ? "true" : undefined}>
          {view.state === "queued" ? (
            <>
              <StageNow view={view} onOpenReport={onOpenReport} />
              <StageTrack steps={view.steps} motion={view.motion} />
            </>
          ) : (
            <>
              <StageTrack steps={view.steps} motion={view.motion} />
              <StageNow view={view} onOpenReport={onOpenReport} />
            </>
          )}
        </div>
      </div>
      <ProgressNotice view={view} tracking={tracking} onResume={onResume} retry={retry} failedPolls={failedPolls} />
      <ProgressLegend steps={view.steps} />
      <div className="ds-progress__live" role="status" aria-live="polite">{buildProgressAnnouncement(view, tracking)}</div>
    </>
  );
}
