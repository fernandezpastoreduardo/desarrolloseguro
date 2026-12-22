import { ReportChip } from "../../ui/report-chip.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { SCORE_V3_COPY } from "../../copy/score-v3-copy.js";
import type { VerdictModel } from "./verdict-presenter.js";

/** Etiquetas de estado de la nota (dictamen 16, D4, D5, D6): «Sin nota», «Provisional» o «Metodología anterior». */
export function VerdictScoreChips({ model }: { model: VerdictModel }) {
  const { score } = model;
  if (score.kind === "unavailable") {
    return <div className="ds-verdict__score-chips"><ReportChip tone="na" icon="dash">{SCORE_V3_COPY.noScoreLabel}</ReportChip></div>;
  }
  if (score.provisional) {
    return <div className="ds-verdict__score-chips"><ReportChip tone="warn" icon="warn">{SCORE_V3_COPY.provisionalLabel}</ReportChip></div>;
  }
  if (score.methodology === "previous") {
    return <div className="ds-verdict__score-chips"><ReportChip tone="na" icon="dot">{SCORE_V3_COPY.previousMethodologyLabel}</ReportChip></div>;
  }
  return null;
}

/** Textos literales bajo la nota: D6 (provisional, con su plegable cerrado) o D4 (metodología anterior). */
export function VerdictScoreNotes({ model }: { model: VerdictModel }) {
  const { score, capValue } = model;
  if (score.kind !== "scored") return null;
  if (score.provisional) {
    return (
      <>
        <p className="ds-verdict__score-note">{SCORE_V3_COPY.provisionalShort}</p>
        <TechnicalDetails summary={SCORE_V3_COPY.provisionalSummary}>
          <p>{SCORE_V3_COPY.provisionalExtended}</p>
          {capValue !== null && <p>{SCORE_V3_COPY.provisionalWithCap}</p>}
        </TechnicalDetails>
      </>
    );
  }
  if (score.methodology === "previous") return <p className="ds-verdict__score-note">{SCORE_V3_COPY.previousMethodologyText}</p>;
  return null;
}
