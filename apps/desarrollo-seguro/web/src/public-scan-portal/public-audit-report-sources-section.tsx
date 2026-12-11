import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { formatAuditDate } from "./public-audit-report-copy.js";

const sourceKindLabel: Record<PublicAuditPublishedReportV1["sources"][number]["kind"], string> = {
  legal_primary: "Fuente jurídica primaria",
  regulator_guidance: "Orientación de organismo regulador",
  technical_standard: "Estándar técnico",
  official_vendor_documentation: "Documentación oficial de proveedor",
  audited_entity_document: "Documento de la entidad auditada",
  independent_research: "Investigación independiente",
  auditor_measurement: "Medición del auditor",
};

export function PublicAuditReportSourcesSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  return (
    <section className="ds-audit-report__section" id="public-audit-sources" aria-labelledby="public-audit-sources-heading">
      <p className="ds-audit-report__eyebrow">Procedencia</p>
      <h2 id="public-audit-sources-heading">Fuentes</h2>
      {report.sources.length === 0
        ? <p>No se registraron fuentes externas para este informe.</p>
        : (
          <ol className="ds-audit-report__source-list">
            {report.sources.map((source) => (
              <li className="ds-audit-report__source" key={`${source.sourceRef}:${source.version}`} id={`public-audit-source-${source.sourceRef}`}>
                <p className="ds-audit-report__eyebrow">{sourceKindLabel[source.kind]}</p>
                <h3>{source.title}</h3>
                <p>{source.issuer} · {source.jurisdiction} · {source.language}</p>
                <dl className="ds-audit-report__definition-grid">
                  <div><dt>Versión</dt><dd>{source.version}</dd></div>
                  <div><dt>Revisión</dt><dd>{source.revision}</dd></div>
                  <div><dt>Licencia</dt><dd>{source.license}</dd></div>
                  <div><dt>Consultada</dt><dd>{formatAuditDate(source.retrievedAt)}</dd></div>
                  <div><dt>Revisada</dt><dd>{formatAuditDate(source.reviewedAt)}</dd></div>
                </dl>
                <a href={source.url} rel="noreferrer" aria-label={`${source.title}, enlace externo`}>
                  Abrir fuente en un sitio externo <span aria-hidden="true">↗</span>
                </a>
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
