import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { buildProgressAnnouncement } from "./progress-announcement.js";
import { ProgressLegend } from "./progress-legend.js";
import { buildProgressMeta } from "./progress-meta.js";
import { ProgressNotice } from "./progress-notice.js";
import type { ProgressView } from "./progress-presenter.js";
import { StageNow } from "./stage-now.js";
import { StageTrack } from "./stage-track.js";
import "./progress-view.scss";

type StateTone = "neutral" | "ok" | "warn" | "fail";

function stateTone(view: ProgressView, tracking: PublicAuditV2Tracking): StateTone {
  if (view.state === "failed") return "fail";
  if (view.state === "incomplete" || tracking === "stopped") return "warn";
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
};

export function ProgressViewPanel({ view, tracking, onResume, onOpenReport, timeZone }: ProgressViewProps) {
  const running = view.state === "queued" || view.state === "running";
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
      <div className="ds-progress__screen" role="group" aria-label="Pasos del análisis">
        <div className="ds-progress__bar" aria-hidden="true"><i /><i /><i /><span>/app/v2/?audit-job=…&amp;audit-host={view.hostname}</span></div>
        <div className="ds-progress__layout">
          <StageTrack steps={view.steps} motion={view.motion} />
          <StageNow view={view} onOpenReport={onOpenReport} />
        </div>
      </div>
      <ProgressNotice view={view} tracking={tracking} onResume={onResume} />
      <ProgressLegend steps={view.steps} />
      <div className="ds-progress__live" role="status" aria-live="polite">{buildProgressAnnouncement(view, tracking)}</div>
    </>
  );
}
