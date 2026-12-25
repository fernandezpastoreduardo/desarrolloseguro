import type { PublicAuditPublishedReportV1 } from "@desarrolloseguro/core/public-audit-published-report-v1";
import type { PublicAuditPublishedReportV2 } from "@desarrolloseguro/core/public-audit-published-report-v2";
import { CONSENT_JOURNEY_COPY } from "../../copy/consent-journey-copy.js";
import type { PictogramName } from "../../ui/pictogram-shapes.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { StateBadge } from "../../ui/state-badge.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { buildConsentJourneyModel, type ConsentJourneyPhase } from "./consent-journey-presenter.js";
import { ConsentJourneyStageHeader } from "./consent-journey-stage-header.js";
import { buildConsentStageModel } from "./consent-journey-stage-presenter.js";
import { ConsentNotice } from "./consent-notice.js";
import { buildConsentNoticeModel } from "./consent-notice-presenter.js";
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
      {phase.caption === null ? null : <p>{phase.caption}</p>}
      <p className="ds-consent-journey__note">{phase.note}</p>
    </li>
  );
}

/**
 * Bloque «Recorrido del consentimiento»: cuatro fases con estado llano; el detalle por observación va en el plegable
 * técnico. Si el informe trae la etapa de consentimiento (T6-2), su cabecera va encima del recorrido; con «No aplica»
 * la sustituye (no se pinta un recorrido vacío ni la frase «cuatro momentos») y solo se conserva el plegable de
 * observaciones si el informe las trae.
 */
export function ConsentJourneyBlock({ report }: { report: Report }) {
  const phases = buildConsentJourneyModel(report);
  const stage = buildConsentStageModel(report);
  const notice = buildConsentNoticeModel(report);
  const replacesJourney = stage?.status === "not_applicable";
  const hasObservations = report.observations.length > 0;
  // «Probamos la web en cuatro momentos» no es cierto si alguna fase no se ejecuta.
  const allPhasesRun = phases.every((phase) => phase.caption !== null);
  // Las fases que esta versión no ejecuta no son dos tarjetas «No medido»: una sola línea lo dice.
  const executed = phases.filter((phase) => phase.caption !== null);
  const notExecuted = phases.filter((phase) => phase.caption === null);
  return (
    <ReportBlock
      id={CONSENT_JOURNEY_COPY.id}
      eyebrow={CONSENT_JOURNEY_COPY.eyebrow}
      title={CONSENT_JOURNEY_COPY.title}
      meaning={replacesJourney || !allPhasesRun ? undefined : CONSENT_JOURNEY_COPY.meaning}
      pictogram={<Pictogram name="cookie" />}
      technical={replacesJourney && !hasObservations ? undefined : (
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
      {notice === null ? null : <ConsentNotice notice={notice} />}
      {stage === null ? null : <ConsentJourneyStageHeader stage={stage} />}
      {replacesJourney ? null : (
        <ol className="ds-consent-journey__list" aria-label={CONSENT_JOURNEY_COPY.listLabel}>
          {executed.map((phase) => <PhaseItem key={phase.phase} phase={phase} />)}
        </ol>
      )}
      {replacesJourney || notExecuted.length === 0 ? null : (
        <p className="ds-consent-journey__not-run">{CONSENT_JOURNEY_COPY.notExecutedLine(notExecuted.map((phase) => phase.label))}</p>
      )}
    </ReportBlock>
  );
}
