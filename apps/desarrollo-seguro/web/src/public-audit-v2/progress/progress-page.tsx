import { useEffect, useMemo, useState } from "react";
import type { PublicAuditV2RequestApi } from "../public-audit-v2-admission-submit.js";
import { publicAuditV2AdmissionApi } from "../public-audit-v2-admission-api.js";
import type { PublicAuditV2JobTarget } from "../public-audit-v2-routes.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader, type PublicAuditV2JobOptions } from "../use-public-audit-v2-job.js";
import { PROGRESS_CONNECTION_COPY } from "./progress-copy.js";
import { CONNECTION_NOTICE_AFTER_FAILURES } from "./progress-notice.js";
import { ProgressLinkError } from "./progress-link-error.js";
import { presentProgress } from "./progress-presenter.js";
import { ProgressSkeleton } from "./progress-skeleton.js";
import { ProgressViewPanel } from "./progress-view.js";
import { useReportOpening } from "./report-opening.js";
import { useHeldJob } from "./use-held-job.js";

const CLOCK_TICK_MS = 1_000;

function navigateTo(href: string): void {
  window.location.assign(href);
}

export type PublicAuditV2ProgressPageProps = {
  /** Identificador y dominio ya validados; null si el enlace no era válido. */
  target: PublicAuditV2JobTarget | null;
  api?: PublicAuditV2JobLoader;
  options?: PublicAuditV2JobOptions;
  timeZone?: string;
  /** API de solicitud para «Reintentar»; por defecto la real. */
  requestApi?: PublicAuditV2RequestApi;
  /** Navegación al trabajo nuevo tras «Reintentar»; por defecto, la del navegador. */
  navigate?: (href: string) => void;
  onComplete?: (reportId: string, hostname: string) => void;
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

function ProgressFollower({ target, api = publicAuditV2AdmissionApi, options, timeZone, requestApi = publicAuditV2AdmissionApi, navigate = navigateTo, onComplete }: Omit<PublicAuditV2ProgressPageProps, "target"> & { target: PublicAuditV2JobTarget }) {
  const { tracked, resume } = usePublicAuditV2Job(api, target, options);
  const now = useClock(tracked.tracking === "active");
  const job = useHeldJob(tracked.job);
  const view = useMemo(() => (job === null ? null : presentProgress(job, now)), [job, now]);

  const openNow = useReportOpening({
    jobId: target.jobId,
    state: job?.state ?? null,
    reportId: view?.openReport?.reportId ?? null,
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
  if (view === null && (tracked.tracking === "stopped" || tracked.failedPolls >= CONNECTION_NOTICE_AFTER_FAILURES)) {
    // Nunca se pudo leer el estado: no es un enlace roto, el servicio o la conexión fallan. Se sigue intentando.
    return (
      <ProgressLinkError
        title="No conseguimos consultar el estado de este análisis"
        detail={`${PROGRESS_CONNECTION_COPY.detail}${tracked.tracking === "stopped" ? " Hemos dejado de intentarlo solos." : ""}`}
        hostname={target.hostname}
        onRetry={tracked.tracking === "stopped" ? resume : undefined}
      />
    );
  }
  if (view === null) {
    return <ProgressSkeleton hostname={target.hostname} />;
  }
  return <ProgressViewPanel view={view} tracking={tracked.tracking} onResume={resume} onOpenReport={openNow} timeZone={timeZone} retry={{ api: requestApi, navigate }} failedPolls={tracked.failedPolls} />;
}

/** Reloj de un segundo para el tiempo transcurrido, ajeno al sondeo; solo corre mientras el seguimiento está activo. */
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
