import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CONSENT_JOURNEY_COPY } from "../../copy/consent-journey-copy.js";
import type { PictogramName } from "../../ui/pictogram-shapes.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { StateBadge } from "../../ui/state-badge.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { buildConsentJourneyModel, type ConsentJourneyPhase } from "./consent-journey-presenter.js";
import "./consent-journey.scss";

type Report = PublicAuditPublishedReportV1 | PublicAuditPublishedReportV2;

const PHASE_PICTOGRAMS: Readonly<Record<ConsentJourneyPhase["phase"], PictogramName>> = {
  before_consent: "cookie",
  rejected: "request",
  accepted: "wire",
  withdrawn: "cookie",
};

function PhaseItem({ phase }: { phase: ConsentJourneyPhase }) {
  return (
    <li className="ds-consent-journey__phase" data-phase={phase.phase} data-state={phase.state}>
      <Pictogram name={PHASE_PICTOGRAMS[phase.phase]} />
      <h3>{phase.position}. {phase.label}</h3>
      <StateBadge state={phase.state} />
      <p>{phase.caption}</p>
      <p className="ds-consent-journey__note">{phase.note}</p>
    </li>
  );
}

/** Bloque «Recorrido del consentimiento»: cuatro fases con estado llano; el detalle por observación va en el plegable técnico. */
export function ConsentJourneyBlock({ report }: { report: Report }) {
  const phases = buildConsentJourneyModel(report);
  return (
    <ReportBlock
      id={CONSENT_JOURNEY_COPY.id}
      eyebrow={CONSENT_JOURNEY_COPY.eyebrow}
      title={CONSENT_JOURNEY_COPY.title}
      meaning={CONSENT_JOURNEY_COPY.meaning}
      pictogram={<Pictogram name="cookie" />}
      technical={(
        <TechnicalDetails summary={CONSENT_JOURNEY_COPY.technicalSummary}>
          <dl className="ds-consent-journey__observations">
            {phases.map((phase) => (
              <div key={phase.phase}>
                <dt>{phase.label}</dt>
                {phase.observations.length === 0
                  ? <dd>{CONSENT_JOURNEY_COPY.noObservations}</dd>
                  : <dd><ul>{phase.observations.map((observation) => <li key={observation.id}>{observation.text}</li>)}</ul></dd>}
              </div>
            ))}
          </dl>
        </TechnicalDetails>
      )}
    >
      <ol className="ds-consent-journey__list" aria-label={CONSENT_JOURNEY_COPY.listLabel}>
        {phases.map((phase) => <PhaseItem key={phase.phase} phase={phase} />)}
      </ol>
    </ReportBlock>
  );
}
