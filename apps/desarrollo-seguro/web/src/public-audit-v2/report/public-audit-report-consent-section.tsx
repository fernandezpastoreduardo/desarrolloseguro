import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { AUDIT_PHASES, getCauseLabel, getObservationStatusLabel, getOutcomeLabel, getPhaseLabel, getPhaseStateLabel } from "./public-audit-report-copy.js";

export function PublicAuditReportConsentSection({ report }: { report: PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2 }) {
  return (
    <section className="ds-audit-report__section" id="public-audit-consent" aria-labelledby="public-audit-consent-heading">
      <p className="ds-audit-report__eyebrow">Cuatro estados comparados</p>
      <h2 id="public-audit-consent-heading">Estados de consentimiento</h2>
      <dl className="ds-audit-report__consent-grid">
        {AUDIT_PHASES.map((phase) => {
          const observations = report.observations.filter((observation) => observation.phase === phase);
          return (
            <div className="ds-audit-report__consent-card" key={phase}>
              <dt>{getPhaseLabel(phase)}</dt>
              <dd><span className="ds-audit-report__state">{getPhaseStateLabel(report.consentStates[phase])}</span></dd>
              {observations.length === 0
                ? <dd className="ds-audit-report__muted">No hay observaciones publicadas para esta fase.</dd>
                : (
                  <dd>
                    <ul className="ds-audit-report__observation-list">
                      {observations.map((observation) => (
                        <li key={`${observation.controlId}:${observation.observedAt}`}>
                          {[
                            getOutcomeLabel(observation.outcome),
                            getObservationStatusLabel(observation.status),
                            ...(observation.causeCode ? [getCauseLabel(observation.causeCode)] : []),
                          ].join(" · ")}
                        </li>
                      ))}
                    </ul>
                  </dd>
                )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
