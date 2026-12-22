import { useEffect, useMemo, useRef, useState } from "react";
import { publicAuditV2AdmissionApi } from "../public-audit-v2-admission-api.js";
import type { PublicAuditV2JobTarget } from "../public-audit-v2-routes.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader, type PublicAuditV2JobOptions } from "../use-public-audit-v2-job.js";
import { ProgressLinkError } from "./progress-link-error.js";
import { presentProgress } from "./progress-presenter.js";
import { ProgressSkeleton } from "./progress-skeleton.js";
import { ProgressViewPanel } from "./progress-view.js";
import { useHeldJob } from "./use-held-job.js";

const CLOCK_TICK_MS = 10_000;

export type PublicAuditV2ProgressPageProps = {
  /** Identificador y dominio ya validados; null si el enlace no era válido. */
  target: PublicAuditV2JobTarget | null;
  api?: PublicAuditV2JobLoader;
  options?: PublicAuditV2JobOptions;
  timeZone?: string;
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

function ProgressFollower({ target, api = publicAuditV2AdmissionApi, options, timeZone, onComplete }: Omit<PublicAuditV2ProgressPageProps, "target"> & { target: PublicAuditV2JobTarget }) {
  const opened = useRef(false);
  const { tracked, resume } = usePublicAuditV2Job(api, target, options);
  const now = useClock(tracked.tracking === "active");
  const job = useHeldJob(tracked.job);
  const view = useMemo(() => (job === null ? null : presentProgress(job, now)), [job, now]);

  useEffect(() => {
    const report = view?.openReport;
    if (!opened.current && onComplete && report) {
      opened.current = true;
      onComplete(report.reportId, target.hostname);
    }
  }, [view, onComplete, target.hostname]);

  if (tracked.tracking === "error") {
    return (
      <ProgressLinkError
        title="No se pudo comprobar el estado de este análisis"
        detail={`Puede que el análisis de ${target.hostname} ya no exista o que el servicio no esté disponible.`}
        hostname={target.hostname}
      />
    );
  }
  if (view === null) {
    return <ProgressSkeleton hostname={target.hostname} />;
  }
  return <ProgressViewPanel view={view} tracking={tracked.tracking} onResume={resume} timeZone={timeZone} />;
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
