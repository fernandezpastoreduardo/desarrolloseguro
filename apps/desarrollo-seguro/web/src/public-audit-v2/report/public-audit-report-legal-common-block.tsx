import { PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1 } from "@desarrolloseguro/core/public-audit-published-copy-v1";
import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { TechnicalDetails } from "../ui/technical-details.js";
import { formatAuditDate } from "./public-audit-report-copy.js";
import { getLegalReportCommonFacts, type LegalReportCommonFacts } from "./public-audit-report-legal-common-facts.js";

export const LEGAL_RECTIFICATION_LEAD_V1 =
  "Los hallazgos se fundamentan en evidencias técnicas obtenidas durante la auditoría y en la metodología vigente en la fecha indicada. El titular del servicio puede solicitar su revisión o rectificación mediante el ";
export const LEGAL_RECTIFICATION_LINK_TEXT_V1 = "procedimiento habilitado por Desarrollo Seguro";
export const LEGAL_RECTIFICATION_HREF_V1 = "/desarrollo-seguro/metodologia.html#si-un-informe-es-erroneo";

/** Bloque común del informe: se muestra una sola vez en «Normativa y procedimiento», no por hallazgo. */
export function LegalReportCommonBlock({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  const facts = getLegalReportCommonFacts(report);
  return (
    <div className="ds-audit-report__legal-provision">
      <dl className="ds-audit-report__definition-grid">
        <div><dt>Fecha de observación</dt><dd>{describeObservation(facts)}</dd></div>
        <div>
          <dt>Versión de metodología</dt>
          <dd>Reglas {facts.methodology.rulesVersion} · Rúbrica {facts.methodology.rubricVersion}</dd>
        </div>
      </dl>
      <TechnicalDetails summary="Detalle técnico: referencias de evidencia">
        <span><strong>Referencias de evidencia usadas por los hallazgos legales:</strong></span>
        {facts.evidenceRefs.length === 0
          ? <span className="ds-audit-report__muted">No hay referencias de evidencia citadas.</span>
          : (
            <ul className="ds-audit-report__source-citations" aria-label="Referencias de evidencia de los hallazgos legales">
              {facts.evidenceRefs.map((ref) => <li key={ref}><code>{ref}</code></li>)}
            </ul>
          )}
      </TechnicalDetails>
      <p>{PUBLIC_AUDIT_LEGAL_CONSEQUENCE_BLOCK_V1}</p>
      <p>
        {LEGAL_RECTIFICATION_LEAD_V1}
        <a href={LEGAL_RECTIFICATION_HREF_V1}>{LEGAL_RECTIFICATION_LINK_TEXT_V1}</a>
        .
      </p>
    </div>
  );
}

function describeObservation(facts: LegalReportCommonFacts): string {
  if (facts.observation === null) return "Fecha de observación no disponible en el informe.";
  const date = `${formatAuditDate(facts.observation.instant)} UTC`;
  return facts.observation.source === "evidence"
    ? date
    : `${date} (fecha de finalización de la auditoría; las evidencias citadas no tienen fecha de observación)`;
}
