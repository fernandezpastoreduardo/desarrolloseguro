import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { formatAuditDate, getCauseLabel, getPhaseLabel, getStageLabel, getTimelineStateLabel } from "./public-audit-report-copy.js";

export function PublicAuditReportTimeline({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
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
      {report.policyVersion === "public-audit-published-report-v2" && <V2NavigationEvents report={report} />}
    </section>
  );
}

function V2NavigationEvents({ report }: { report: PublicAuditPublishedReportV2 }) {
  const events = [
    ...report.navigationEvents.requestedNavigations.map((event) => ({
      key: `requested:${event.navigationId}`,
      observedAt: event.requestedDocumentObservedAt,
      label: `Documento solicitado: ${event.requestedDocumentHostname} (${event.requestedDocumentScheme.toUpperCase()})`,
      status: event.requestedDocumentStatusCode === null ? "Respuesta no observada" : `HTTP ${event.requestedDocumentStatusCode}`,
      branch: event.branch,
      phase: event.phase,
      checkpoint: event.checkpoint,
    })),
    ...report.navigationEvents.redirectChain.map((event) => ({
      key: `redirect:${event.navigationId}:${event.sequence}`,
      observedAt: event.observedAt,
      label: `${event.fromHostname} (${event.fromScheme.toUpperCase()}) → ${event.toHostname} (${event.toScheme.toUpperCase()})`,
      status: `HTTP ${event.statusCode}; destino ${event.destinationStatusCode === null ? "sin respuesta observada" : `HTTP ${event.destinationStatusCode}`}`,
      branch: event.branch,
      phase: event.phase,
      checkpoint: event.checkpoint,
    })),
    ...report.navigationEvents.documentNavigations.map((event) => ({
      key: `document:${event.navigationId}:${event.sequence}`,
      observedAt: event.observedAt,
      label: `${event.fromHostname} (${event.fromScheme.toUpperCase()}) → ${event.toHostname} (${event.toScheme.toUpperCase()})`,
      status: event.responseStatusCode === null ? "Respuesta no observada" : `HTTP ${event.responseStatusCode}`,
      branch: event.branch,
      phase: event.phase,
      checkpoint: event.checkpoint,
    })),
  ].sort((left, right) => (left.observedAt ?? "").localeCompare(right.observedAt ?? ""));

  return (
    <>
      <h3>Navegaciones observadas</h3>
      {events.length === 0
        ? <p>No hay transiciones de navegación publicables. El destino final solo se muestra si quedó acreditado.</p>
        : (
          <ol className="ds-audit-report__navigation-events" aria-label="Navegaciones públicas observadas">
            {events.map((event) => (
              <li key={event.key}>
                <strong>{event.label}</strong>
                <span>{event.status}</span>
                <span>{getBranchLabel(event.branch)} · {getPhaseLabel(event.phase === "after_withdrawal" ? "withdrawn" : event.phase)} · {getCheckpointLabel(event.checkpoint)}</span>
                {event.observedAt && <time dateTime={event.observedAt}>{formatAuditDate(event.observedAt)} UTC</time>}
              </li>
            ))}
          </ol>
        )}
      <p className="ds-audit-report__muted">Las rutas y parámetros de las páginas no se incluyen en el informe público.</p>
    </>
  );
}

function getCheckpointLabel(checkpoint: "initial" | "after_action" | "after_reload"): string {
  return {
    initial: "carga inicial",
    after_action: "después de la acción",
    after_reload: "después de recargar",
  }[checkpoint];
}

function getBranchLabel(branch: "reject" | "accept_withdraw"): string {
  return branch === "reject" ? "rama de rechazo" : "rama de aceptación y retirada";
}
