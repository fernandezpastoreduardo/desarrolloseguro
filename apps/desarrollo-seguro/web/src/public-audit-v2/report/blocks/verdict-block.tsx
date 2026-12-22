import { MetricTile } from "../../ui/metric-tile.js";
import { ScoreRing } from "../../ui/score-ring.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import { VerdictHeader } from "./verdict-header.js";
import type { VerdictModel } from "./verdict-presenter.js";
import "./verdict.scss";

/** Cabecera y veredicto (spec §6.2, bloque 10). Nada se pliega: es lo primero que lee la persona. */
export function VerdictBlock({ model }: { model: VerdictModel }) {
  const { score, counts } = model;
  return (
    <article className="ds-verdict" aria-label="Resumen del informe">
      <VerdictHeader model={model} />
      <div className="ds-verdict__body">
        {score.kind === "scored"
          ? <ScoreRing score={score.value} />
          : <ScoreRing score={null} reason={score.reason} />}
        <div className="ds-verdict__text">
          <p className="ds-verdict__eyebrow">{VERDICT_COPY.verdictEyebrow}</p>
          <h2>{score.kind === "scored" ? `${VERDICT_COPY.scoreName}: ${score.value} de 100` : VERDICT_COPY.noScoreTitle}</h2>
          {score.kind === "scored" && <p className="ds-verdict__score-footnote">{VERDICT_COPY.scoreFootnote}</p>}
          {score.kind === "unavailable" && (score.stage || score.cause) && (
            <div className="ds-verdict__no-score" role="status">
              {score.stage && <p>Etapa: {score.stage}.</p>}
              {score.cause && <p>Causa: {score.cause}</p>}
            </div>
          )}
          <h3>{model.summary.title}</h3>
          <p>{model.summary.description}</p>
          <p className="ds-verdict__strong">{VERDICT_COPY.scoreExplanation}</p>
          <p>
            {model.capsFromLegal ? `${VERDICT_COPY.capsLegalSentence} ` : ""}
            {VERDICT_COPY.unmeasuredSentence}
          </p>
        </div>
      </div>
      <DimensionSummaryBlock />
      {model.caps.length > 0 && (
        <div className="ds-verdict__caps" role="group" aria-label={VERDICT_COPY.capsGroupLabel}>
          <h3>{VERDICT_COPY.capsHeading}</h3>
          <ul>
            {model.caps.map((cap) => (
              <li key={cap.key}>
                <strong>{cap.label}</strong>
                {cap.groupTitles.length > 0
                  ? <span> Grupo causal: {cap.groupTitles.join("; ")}.</span>
                  : <span> Grupo causal acreditado en la rúbrica.</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="ds-verdict__counts" role="list" aria-label={VERDICT_COPY.countsLabel}>
        <MetricTile role="listitem" state="measured" value={String(counts.legal)} label={VERDICT_COPY.countLegal} tone={counts.legal > 0 ? "fail" : "default"} />
        <MetricTile role="listitem" state="measured" value={String(counts.pending)} label={VERDICT_COPY.countPending} />
        <MetricTile role="listitem" state="measured" value={String(counts.unmeasured)} label={VERDICT_COPY.countUnmeasured} />
      </div>
      <p className="ds-verdict__disclaimer">{VERDICT_COPY.disclaimer}</p>
    </article>
  );
}
