import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import {
  getCertaintyLabel,
  getDataCategoryLabel,
  getEvidenceSubjectLabel,
  getEvidenceTypeLabel,
  getPhaseLabel,
  getRecipientObservationLabel,
} from "./public-audit-report-copy.js";

export function PublicAuditReportDataSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  return (
    <section className="ds-audit-report__section" id="public-audit-data" aria-labelledby="public-audit-data-heading">
      <p className="ds-audit-report__eyebrow">Qué se observó en la navegación</p>
      <h2 id="public-audit-data-heading">Datos y destinatarios</h2>
      <p className="ds-audit-report__status-note">{getRecipientObservationLabel(report.recipientObservationStatus)}</p>
      {report.dataFlows.length === 0
        ? <p>No hay flujos de datos publicables para mostrar.</p>
        : (
          <ul className="ds-audit-report__flow-list">
            {report.dataFlows.map((flow, index) => (
              <li className="ds-audit-report__flow" key={`${flow.phase}:${flow.destinationHostname}:${index}`}>
                <h3>{flow.destinationHostname}</h3>
                <dl className="ds-audit-report__definition-grid">
                  <div><dt>Categoría</dt><dd>{getDataCategoryLabel(flow.dataCategory)}</dd></div>
                  <div><dt>Fase</dt><dd>{getPhaseLabel(flow.phase)}</dd></div>
                  <div><dt>Certeza de observación</dt><dd>{getCertaintyLabel(flow.certainty)}</dd></div>
                  <div><dt>Evidencia asociada</dt><dd>{flow.evidenceRefs.length} referencia(s) pública(s)</dd></div>
                </dl>
                <div className="ds-audit-report__attributions">
                  <h4>Atribuciones verificadas</h4>
                  {Object.entries({ servicio: flow.recipient.service, empresa: flow.recipient.organization, jurisdicción: flow.recipient.jurisdiction })
                    .filter((entry): entry is [string, NonNullable<typeof entry[1]>] => entry[1] !== undefined)
                    .map(([label, attribution]) => (
                      <p key={label}>
                        {label}: <strong>{attribution.name}</strong>
                        <span className="ds-audit-report__muted"> · {attribution.sourceRefs.length} fuente(s), {attribution.evidenceRefs.length} evidencia(s)</span>
                        <SourceCitations sourceRefs={attribution.sourceRefs} report={report} />
                      </p>
                    ))}
                  {!flow.recipient.service && !flow.recipient.organization && !flow.recipient.jurisdiction && (
                    <p className="ds-audit-report__muted">Servicio, empresa y jurisdicción no verificados.</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

      <details className="ds-audit-report__details">
        <summary>Evidencia pública resumida ({report.evidence.length})</summary>
        <ul className="ds-audit-report__evidence-list">
          {report.evidence.map((item) => (
            <li key={item.evidenceRef}>
              <strong>{getEvidenceTypeLabel(item.type)}</strong>
              <span>{getPhaseLabel(item.phase)}</span>
              <span>{getEvidenceSubjectLabel(item)}</span>
            </li>
          ))}
        </ul>
        <p className="ds-audit-report__muted">Los payloads, valores de cookies y contenido de formularios no se publican.</p>
      </details>
    </section>
  );
}

function SourceCitations({ sourceRefs, report }: { sourceRefs: string[]; report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  const sources = sourceRefs
    .map((sourceRef) => report.sources.find((source) => source.sourceRef === sourceRef))
    .filter((source) => source !== undefined);
  if (sources.length === 0) return null;
  return (
    <span className="ds-audit-report__attribution-sources">
      {sources.map((source) => (
        <a key={source.sourceRef} href={`#public-audit-source-${source.sourceRef}`}>
          Fuente para atribución: {source.title}
        </a>
      ))}
    </span>
  );
}
