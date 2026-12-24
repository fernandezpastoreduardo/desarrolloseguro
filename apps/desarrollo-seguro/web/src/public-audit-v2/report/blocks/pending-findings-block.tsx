import { Pictogram } from "../../ui/pictogram.js";
import { FactCard } from "../../ui/fact-card.js";
import { ReportBlock } from "../../ui/report-block.js";
import { PENDING_FINDINGS_COPY } from "../../copy/legal-findings-copy.js";
import { MeasurementNotes } from "./measurement-notes.js";
import { SourceReferences } from "./source-references.js";
import type { PendingCandidateModel, PendingFindingsModel, ReviewHintModel } from "./pending-findings-presenter.js";

/** Candidatos y pistas de Luna: nunca como hecho acreditado y fuera de la puntuación. */
export function PendingFindingsBlock({ model }: { model: PendingFindingsModel }) {
  return (
    <ReportBlock
      id="pending-findings"
      eyebrow={PENDING_FINDINGS_COPY.eyebrow}
      title={PENDING_FINDINGS_COPY.title}
      meaning={PENDING_FINDINGS_COPY.meaning}
      pictogram={<Pictogram name="lens" />}
    >
      {model.candidates.length > 0 ? (
        <ul className="ds-fact-list" aria-label="Pendientes de confirmar">
          {model.candidates.map((candidate) => <li key={candidate.findingId}><CandidateCard candidate={candidate} /></li>)}
        </ul>
      ) : null}
      {model.hints.length > 0 ? (
        <>
          <p className="ds-fact__note">{PENDING_FINDINGS_COPY.hintsIntro}</p>
          <ul className="ds-fact-list" aria-label="Pistas de revisión">
            {model.hints.map((hint) => <li key={hint.advisoryRef}><HintCard hint={hint} /></li>)}
          </ul>
        </>
      ) : null}
    </ReportBlock>
  );
}

function CandidateCard({ candidate }: { candidate: PendingCandidateModel }) {
  return (
    <FactCard id={`pending-finding-${candidate.findingId}`} level="pending-confirmation" heading={candidate.title}>
      <p className="ds-fact__text">{candidate.description}</p>
      <p className="ds-fact__note">{candidate.certaintyAndPhase}</p>
      {candidate.identifierProof ? <p className="ds-fact__text"><b>Prueba observada:</b> {candidate.identifierProof}.</p> : null}
      <p className="ds-fact__note">{PENDING_FINDINGS_COPY.candidateNotice}</p>
      {candidate.measurement ? <MeasurementNotes observedAt={candidate.measurement.observedAt} conditions={candidate.measurement.conditions} disclaimer={false} /> : null}
    </FactCard>
  );
}

function HintCard({ hint }: { hint: ReviewHintModel }) {
  return (
    <FactCard id={`review-hint-${hint.advisoryRef}`} level="review-hint" heading={hint.title}>
      <p className="ds-fact__text">{hint.description}</p>
      <p className="ds-fact__note">Evidencia relacionada: {hint.evidenceCount} referencia(s). El contenido bruto no se publica.</p>
      <SourceReferences titles={hint.sourceTitles} />
    </FactCard>
  );
}
