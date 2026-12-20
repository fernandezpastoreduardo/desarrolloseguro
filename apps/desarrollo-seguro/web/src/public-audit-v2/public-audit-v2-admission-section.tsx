import { publicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import { submitAnalysisRequest, type PublicAuditV2RequestApi } from "./public-audit-v2-admission-submit.js";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";
import "./public-audit-v2-admission.scss";

export type PublicAuditV2AdmissionSectionProps = {
  api?: PublicAuditV2RequestApi;
  /** Navega a la vista de progreso del análisis admitido. */
  navigate?: (href: string) => void;
};

function navigateTo(href: string): void {
  window.location.assign(href);
}

export function PublicAuditV2AdmissionSection({ api = publicAuditV2AdmissionApi, navigate = navigateTo }: PublicAuditV2AdmissionSectionProps) {
  return (
    <section aria-labelledby="ds-audit-v2-admission-heading" className="ds-audit-v2-admission">
      <h2 id="ds-audit-v2-admission-heading">Solicitar análisis</h2>
      <p>Pide la observación de un dominio. Al admitirse, verás el progreso en su propia página y, cuando termine, el informe.</p>
      <PublicAuditV2RequestForm
        onSubmit={async (hostname) => {
          const result = await submitAnalysisRequest(api, hostname);
          if (result.ok) navigate(result.href);
          return result;
        }}
      />
    </section>
  );
}
