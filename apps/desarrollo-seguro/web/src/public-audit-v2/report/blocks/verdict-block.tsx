import { MetricTile } from "../../ui/metric-tile.js";
import { ScoreRing } from "../../ui/score-ring.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { KeyPointsBlock } from "./key-points-block.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import { VerdictBlockingObservations } from "./verdict-blocking-observations.js";
import { VerdictCaps } from "./verdict-caps.js";
import { VerdictHeader } from "./verdict-header.js";
import { VerdictScoreChips, VerdictScoreNotes } from "./verdict-score-notes.js";
import type { VerdictModel } from "./verdict-presenter.js";
import "./verdict.scss";

/** Cabecera y veredicto (spec §6.2, bloque 10). Nada se pliega: es lo primero que lee la persona. */
export function VerdictBlock({ model }: { model: VerdictModel }) {
  const { score, counts, scoreHidden } = model;
  // Con aviso T1 (dictamen 25) no se muestra la cifra: el anillo y el título usan un texto sin número.
  const showNumber = score.kind === "scored" && !scoreHidden;
  const ringReason = score.kind === "unavailable"
    ? score.reason
    : "Nota provisional no disponible";
  return (
    <article className="ds-verdict" aria-label="Resumen del informe">
      <VerdictHeader model={model} />
      <div className="ds-verdict__body">
        {score.kind === "scored" && showNumber
          ? <ScoreRing score={score.value} />
          : <ScoreRing score={null} reason={ringReason} />}
        <div className="ds-verdict__text">
          <p className="ds-verdict__eyebrow">{VERDICT_COPY.verdictEyebrow}</p>
          <h2>{score.kind === "scored" && showNumber ? `${VERDICT_COPY.scoreName}: ${score.value} de 100` : VERDICT_COPY.noScoreTitle}</h2>
          {model.homePageObserved && <p className="ds-verdict__scope">{VERDICT_COPY.singlePageScope}</p>}
          <VerdictScoreChips model={model} />
          {score.kind === "scored" && showNumber && <p className="ds-verdict__score-footnote">{VERDICT_COPY.scoreFootnote}</p>}
          <VerdictScoreNotes model={model} />
          {score.kind === "unavailable" && <VerdictBlockingObservations items={score.blocking} />}
          {score.kind === "unavailable" && score.blocking.length === 0 && (score.stage || score.cause) && (
            <div className="ds-verdict__no-score" role="status">
              {score.stage && <p>Etapa: {score.stage}.</p>}
              {score.cause && <p>Causa: {score.cause}</p>}
            </div>
          )}
          {model.summary !== null && (
            <>
              <h3>{model.summary.title}</h3>
              <p>{model.summary.description}</p>
            </>
          )}
          <p className="ds-verdict__strong">{VERDICT_COPY.scoreExplanation}</p>
          <p>{VERDICT_COPY.unmeasuredSentence}</p>
        </div>
      </div>
      {model.keyPoints !== null && <KeyPointsBlock model={model.keyPoints} />}
      <DimensionSummaryBlock dimensions={model.dimensions} note={model.twoStorageFactsNote} missingReasons={model.missingReasons} security={model.security}
        accessibility={model.accessibility} transparency={model.transparency}
        results={model.unscoredResults} />
      <VerdictCaps model={model} />
      <div className="ds-verdict__counts" role="list" aria-label={VERDICT_COPY.countsLabel}>
        <MetricTile role="listitem" state="measured" value={String(counts.legal)} label={VERDICT_COPY.countLegal} tone={counts.legal > 0 ? "fail" : "default"} />
        <MetricTile role="listitem" state="measured" value={String(counts.pending)} label={VERDICT_COPY.countPending} />
        {counts.unmeasured !== null && <MetricTile role="listitem" state="measured" value={String(counts.unmeasured)} label={VERDICT_COPY.countUnmeasured} />}
      </div>
      <p className="ds-verdict__disclaimer">{VERDICT_COPY.disclaimer}</p>
    </article>
  );
}
