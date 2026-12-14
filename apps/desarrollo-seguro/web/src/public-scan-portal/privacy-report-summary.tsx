import { type PublicReport } from "./public-scan-contract.js";
import { PrivacyCookieAuditSection } from "./privacy-cookie-audit-section.js";

export function PrivacyReportSummary({ assessment, scoreLabel }: {
  assessment: NonNullable<PublicReport["privacyAssessment"]>;
  scoreLabel: string;
}) {
  return (
    <section className="ds-portal__privacy" aria-labelledby="privacy-summary-heading">
      <p className="ds-portal__eyebrow">Nota independiente</p>
      <h3 id="privacy-summary-heading">Privacidad</h3>
      <p>
        {scoreLabel}
      </p>
      <dl className="ds-portal__privacy-evidence">
        <div><dt>Cookies observadas</dt><dd>{assessment.evidence.cookieNames.join(", ") || "Ninguna detectada"}</dd></div>
        <div><dt>Proveedores identificados</dt><dd>{assessment.evidence.providers.join(", ") || "Ninguno identificado"}</dd></div>
        <div><dt>Dominios de terceros</dt><dd>{assessment.evidence.domains.join(", ") || "Ninguno observado"}</dd></div>
      </dl>
      {assessment.evidence.cookieAudit && (
        <PrivacyCookieAuditSection audit={assessment.evidence.cookieAudit} />
      )}
    </section>
  );
}
