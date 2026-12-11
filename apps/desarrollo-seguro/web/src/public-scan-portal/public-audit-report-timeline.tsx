import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core";
import { formatAuditDate, getCauseLabel, getStageLabel, getTimelineStateLabel } from "./public-audit-report-copy.js";

export function PublicAuditReportTimeline({ report }: { report: PublicAuditPublishedReportV1 }) {
  return (
    <section className="ds-audit-report__section" id="public-audit-timeline" aria-labelledby="public-audit-timeline-heading">
      <p className="ds-audit-report__eyebrow">Cómo se hizo</p>
      <h2 id="public-audit-timeline-heading">Cronología</h2>
      <p>Intervalo observado: {formatAuditDate(report.startedAt)} – {formatAuditDate(report.completedAt)} UTC.</p>
      <ol className="ds-audit-report__timeline" aria-label="Cronología de la auditoría">
        {report.timeline.map((item) => (
          <li key={item.stage} className="ds-audit-report__timeline-item" data-state={item.state}>
            <div className="ds-audit-report__timeline-marker" aria-hidden="true" />
            <div className="ds-audit-report__timeline-copy">
              <h3>{getStageLabel(item.stage)}</h3>
              <p><span className="ds-audit-report__state">{getTimelineStateLabel(item.state)}</span></p>
              {item.causeCode && <p className="ds-audit-report__cause">{getCauseLabel(item.causeCode)}</p>}
              {item.startedAt && item.completedAt && (
                <p className="ds-audit-report__time">De {formatAuditDate(item.startedAt)} a {formatAuditDate(item.completedAt)}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <h3>Redirecciones observadas</h3>
      {report.redirectChain.length === 0
        ? <p>No se observaron redirecciones.</p>
        : (
          <ol className="ds-audit-report__redirects">
            {report.redirectChain.map((redirect, index) => (
              <li key={`${redirect.fromHostname}:${redirect.toHostname}:${redirect.statusCode}:${index}`}>
                Redirección observada: {redirect.fromHostname} → {redirect.toHostname} (HTTP {redirect.statusCode})
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
