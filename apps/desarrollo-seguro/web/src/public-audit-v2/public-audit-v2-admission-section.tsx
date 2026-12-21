import type { ReactNode } from "react";
import { publicAuditV2AdmissionApi } from "./public-audit-v2-admission-api.js";
import { submitAnalysisRequest, type PublicAuditV2RequestApi } from "./public-audit-v2-admission-submit.js";
import { PublicAuditV2RequestForm } from "./public-audit-v2-request-form.js";
import "./public-audit-v2-admission.scss";

export type PublicAuditV2AdmissionSectionProps = {
  api?: PublicAuditV2RequestApi;
  /** Navega a la vista de progreso del análisis admitido. */
  navigate?: (href: string) => void;
  /** Enlace u otra acción secundaria que se muestra junto al botón de solicitar. */
  children?: ReactNode;
};

function navigateTo(href: string): void {
  window.location.assign(href);
}

export function PublicAuditV2AdmissionSection({ api = publicAuditV2AdmissionApi, navigate = navigateTo, children }: PublicAuditV2AdmissionSectionProps) {
  return (
    <div className="ds-audit-v2-admission">
      <PublicAuditV2RequestForm
        secondaryAction={children}
        onSubmit={async (hostname) => {
          const result = await submitAnalysisRequest(api, hostname);
          if (result.ok) navigate(result.href);
          return result;
        }}
      />
    </div>
  );
}
