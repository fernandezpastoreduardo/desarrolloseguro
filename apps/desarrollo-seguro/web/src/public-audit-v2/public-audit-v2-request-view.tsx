import { REQUEST_VIEW_COPY } from "./copy/request-view-copy.js";
import { PublicAuditV2AdmissionSection, type PublicAuditV2AdmissionSectionProps } from "./public-audit-v2-admission-section.js";
import { PublicAuditV2RequestSteps } from "./public-audit-v2-request-steps.js";
import { buildHistoryEntryHref } from "./public-audit-v2-routes.js";
import "./public-audit-v2-request-view.scss";

/** Vista «Solicitar análisis» (D-UI-10): propia, con su h1; no es un ancla de otra vista. */
export function PublicAuditV2RequestView({ api, navigate }: Pick<PublicAuditV2AdmissionSectionProps, "api" | "navigate">) {
  return (
    <main className="ds-audit-v2 ds-request" aria-labelledby="ds-audit-v2-heading">
      <div className="ds-request__content">
        <div className="ds-request__intro">
          <p className="ds-request__eyebrow">{REQUEST_VIEW_COPY.eyebrow}</p>
          <h1 id="ds-audit-v2-heading">{REQUEST_VIEW_COPY.title}</h1>
          <p className="ds-request__lead">{REQUEST_VIEW_COPY.lead}</p>
          <PublicAuditV2AdmissionSection api={api} navigate={navigate}>
            <a className="ds-request__history-link" href={buildHistoryEntryHref()}>{REQUEST_VIEW_COPY.historyLink}</a>
          </PublicAuditV2AdmissionSection>
        </div>
        <PublicAuditV2RequestSteps />
      </div>
    </main>
  );
}
