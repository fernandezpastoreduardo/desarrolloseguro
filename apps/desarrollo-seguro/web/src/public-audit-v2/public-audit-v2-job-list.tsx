import { presentPublicAuditV2Job, type TrackedPublicAuditV2Job } from "./public-audit-v2-job-presenter.js";

export type PublicAuditV2JobListProps = {
  jobs: readonly TrackedPublicAuditV2Job[];
  onResume: (jobId: string) => void;
};

export function PublicAuditV2JobList({ jobs, onResume }: PublicAuditV2JobListProps) {
  if (jobs.length === 0) return null;
  return (
    <section aria-labelledby="ds-audit-v2-jobs-heading" className="ds-audit-v2-admission__jobs">
      <h3 id="ds-audit-v2-jobs-heading">Análisis de esta sesión</h3>
      <p className="ds-audit-v2-admission__hint">La lista se vacía al recargar la página; los informes publicados siguen en el historial.</p>
      <ul>
        {jobs.map((tracked) => {
          const view = presentPublicAuditV2Job(tracked);
          return (
            <li key={tracked.jobId}>
              <strong>{tracked.hostname}</strong>
              <span className="ds-audit-v2-admission__state" role="status">{view.stateLabel}</span>
              {view.detail !== null && <span className="ds-audit-v2-admission__detail">{view.detail}</span>}
              {view.reportHref !== null && <a href={view.reportHref}>Abrir informe</a>}
              {view.canResume && <button onClick={() => onResume(tracked.jobId)} type="button">Reanudar seguimiento</button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
