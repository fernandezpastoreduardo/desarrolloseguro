import type { ReactNode } from "react";
import { ReportChip } from "../../ui/report-chip.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { SCORE_V3_COPY, scoringCoverageSentence } from "../../copy/score-v3-copy.js";
import type { VerdictModel } from "./verdict-presenter.js";

function scoreStateChip(model: VerdictModel): ReactNode {
  const { score } = model;
  if (model.inconclusiveBeforeChoice) return <ReportChip tone="na" icon="dot">{SCORE_V3_COPY.previousMethodologyLabel}</ReportChip>;
  if (score.kind === "unavailable") return <ReportChip tone="na" icon="dash">{SCORE_V3_COPY.noScoreLabel}</ReportChip>;
  if (score.provisional) return <ReportChip tone="warn" icon="warn">{SCORE_V3_COPY.provisionalLabel}</ReportChip>;
  if (score.methodology === "previous") return <ReportChip tone="na" icon="dot">{SCORE_V3_COPY.previousMethodologyLabel}</ReportChip>;
  return null;
}

/**
 * Etiqueta de estado de la nota (dictamen 16, D4, D5, D6: «Sin nota», «Provisional» o «Metodología anterior») seguida de
 * la cobertura D1 «N de M comprobaciones que puntúan resueltas.» cuando existe.
 */
export function VerdictScoreChips({ model }: { model: VerdictModel }) {
  const chip = scoreStateChip(model);
  const { coverage } = model;
  if (chip === null && coverage === null) return null;
  return (
    <div className="ds-verdict__score-chips">
      {chip}
      {coverage !== null && <span className="ds-verdict__coverage">{scoringCoverageSentence(coverage.resolved, coverage.total)}</span>}
    </div>
  );
}

/** Aviso de rúbrica sin Seguridad (dictamen 39, p. 7) y, después, los textos literales bajo la nota. */
export function VerdictScoreNotes({ model }: { model: VerdictModel }) {
  const notice = model.rubricNotice === null ? null : <p className="ds-verdict__score-note">{model.rubricNotice}</p>;
  return (
    <>
      {notice}
      {model.candidateNote !== null && <p className="ds-verdict__score-note">{model.candidateNote}</p>}
      {model.installedBeforeChoiceNote !== null && (
        <p className="ds-verdict__score-note">
          {model.installedBeforeChoiceNote.title !== null && <strong>{model.installedBeforeChoiceNote.title} </strong>}
          {model.installedBeforeChoiceNote.text}
        </p>
      )}
      {model.firstLayerNote !== null && (
        <p className="ds-verdict__score-note">
          {model.firstLayerNote.title !== null && <strong>{model.firstLayerNote.title} </strong>}
          {model.firstLayerNote.text}
        </p>
      )}
      <ScoreNotesBody model={model} />
    </>
  );
}

/** Textos literales bajo la nota: D6 (provisional, con su plegable cerrado) o D4 (metodología anterior). */
function ScoreNotesBody({ model }: { model: VerdictModel }) {
  const { score, capValue, provisionalHttpNote } = model;
  // Aviso T1 (HTTP sin cifrar, observación incompleta): texto aprobado, visible aunque la nota no tenga número.
  const httpNote = provisionalHttpNote === null ? null : <p className="ds-verdict__score-note">{provisionalHttpNote}</p>;
  if (score.kind !== "scored") return httpNote;
  if (score.provisional) {
    return (
      <>
        {httpNote}
        <p className="ds-verdict__score-note">{SCORE_V3_COPY.provisionalShort}</p>
        <TechnicalDetails summary={SCORE_V3_COPY.provisionalSummary}>
          <p>{SCORE_V3_COPY.provisionalExtended}</p>
          {capValue !== null && <p>{SCORE_V3_COPY.provisionalWithCap}</p>}
        </TechnicalDetails>
      </>
    );
  }
  if (score.methodology === "previous") {
    return (
      <>
        {httpNote}
        <p className="ds-verdict__score-note">{SCORE_V3_COPY.previousMethodologyText}</p>
      </>
    );
  }
  return httpNote;
}
