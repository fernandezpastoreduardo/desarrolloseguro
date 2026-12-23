import { useEffect, useMemo, useState } from "react";
import { publicAuditV2AdmissionApi, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import type { PublicAuditV2JobTarget } from "../public-audit-v2-routes.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader, type PublicAuditV2JobOptions } from "../use-public-audit-v2-job.js";
import { buildFailureAnnouncement, presentFailure, type FailureView } from "./failure-presenter.js";
import { FailureViewPanel } from "./failure-view.js";
import { buildProgressAnnouncement } from "./progress-announcement.js";
import { ProgressLinkError } from "./progress-link-error.js";
import { presentProgress, type ProgressJob, type ProgressView } from "./progress-presenter.js";
import { ProgressSkeleton } from "./progress-skeleton.js";
import { ProgressViewPanel } from "./progress-view.js";
import { useReportOpening } from "./report-opening.js";
import { useHeldJob } from "./use-held-job.js";

const CLOCK_TICK_MS = 10_000;

export type PublicAuditV2ProgressPageProps = {
  /** Identificador y dominio ya validados; null si el enlace no era válido. */
  target: PublicAuditV2JobTarget | null;
  api?: PublicAuditV2JobLoader;
  options?: PublicAuditV2JobOptions;
  timeZone?: string;
  onComplete?: (reportId: string, hostname: string) => void;
  /** «Reintentar» tras un fallo: pide otro análisis y navega a su vista. */
  requestApi?: PublicAuditV2RequestApi;
  navigate?: (href: string) => void;
};

export function PublicAuditV2ProgressPage({ target, ...rest }: PublicAuditV2ProgressPageProps) {
  if (target === null) {
    return (
      <ProgressLinkError
        title="El enlace de este análisis no es válido"
        detail="El identificador o el dominio no son correctos, así que no se ha consultado nada."
      />
    );
  }
  return <ProgressFollower target={target} {...rest} />;
}

function navigateTo(href: string): void {
  window.location.assign(href);
}

type FollowerProps = Omit<PublicAuditV2ProgressPageProps, "target"> & { target: PublicAuditV2JobTarget };

function ProgressFollower({
  target, api = publicAuditV2AdmissionApi, options, timeZone, onComplete,
  requestApi = publicAuditV2AdmissionApi, navigate = navigateTo,
}: FollowerProps) {
  const { tracked, resume } = usePublicAuditV2Job(api, target, options);
  const now = useClock(tracked.tracking === "active");
  const job = useHeldJob(tracked.job);
  const screen = useMemo(() => (job === null ? null : presentScreen(job, now)), [job, now]);

  const openNow = useReportOpening({
    jobId: target.jobId,
    state: job?.state ?? null,
    reportId: screen?.kind === "progress" ? (screen.view.openReport?.reportId ?? null) : null,
    onOpen: onComplete && ((reportId) => onComplete(reportId, target.hostname)),
  });

  if (tracked.tracking === "error") {
    return (
      <ProgressLinkError
        title="No se pudo comprobar el estado de este análisis"
        detail={`Puede que el análisis de ${target.hostname} ya no exista o que el servicio no esté disponible.`}
        hostname={target.hostname}
      />
    );
  }
  return (
    <>
      {screen === null ? (
        <ProgressSkeleton hostname={target.hostname} />
      ) : screen.kind === "failed" ? (
        <FailureViewPanel view={screen.view} api={requestApi} navigate={navigate} timeZone={timeZone} />
      ) : (
        <ProgressViewPanel view={screen.view} tracking={tracked.tracking} onResume={resume} onOpenReport={openNow} timeZone={timeZone} />
      )}
      {/* Fuera de las dos vistas: la región sigue montada al pasar a fallido y se anuncia el cambio. */}
      <div className="ds-progress__live" role="status" aria-live="polite">{announce(screen, tracked.tracking)}</div>
    </>
  );
}

type Screen = { kind: "progress"; view: ProgressView } | { kind: "failed"; view: FailureView };

function presentScreen(job: PublicAuditV2Job, now: Date): Screen {
  return job.state === "failed"
    ? { kind: "failed", view: presentFailure(job) }
    : { kind: "progress", view: presentProgress(job as ProgressJob, now) };
}

function announce(screen: Screen | null, tracking: PublicAuditV2Tracking): string {
  if (screen === null) return "";
  return screen.kind === "failed" ? buildFailureAnnouncement(screen.view) : buildProgressAnnouncement(screen.view, tracking);
}

/** Reloj grueso para el tiempo transcurrido; solo corre mientras el seguimiento está activo. */
function useClock(active: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return undefined;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}
