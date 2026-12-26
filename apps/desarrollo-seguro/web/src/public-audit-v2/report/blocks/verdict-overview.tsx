import { MetricTile } from "../../ui/metric-tile.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
import { KeyPointsBlock } from "./key-points-block.js";
import { DimensionSummaryBlock } from "./dimension-summary-block.js";
import type { VerdictModel } from "./verdict-presenter.js";

/** Resto del resumen: lo más importante, las notas por partes, el recuento y el descargo. */
export function VerdictOverview({ model }: { model: VerdictModel }) {
  const { counts } = model;
  return (
    <div className="ds-verdict__card">
      {model.keyPoints !== null && <KeyPointsBlock model={model.keyPoints} />}
      <DimensionSummaryBlock dimensions={model.dimensions} note={model.twoStorageFactsNote} missingReasons={model.missingReasons} security={model.security}
        accessibility={model.accessibility} transparency={model.transparency}
        results={model.unscoredResults} grouping={model.grouping} />
      <div className="ds-verdict__counts" role="list" aria-label={VERDICT_COPY.countsLabel}>
        <MetricTile role="listitem" state="measured" value={String(counts.legal)} label={VERDICT_COPY.countLegal} tone={counts.legal > 0 ? "fail" : "default"} />
        <MetricTile role="listitem" state="measured" value={String(counts.pending)} label={VERDICT_COPY.countPending} />
        {counts.unmeasured !== null && <MetricTile role="listitem" state="measured" value={String(counts.unmeasured)} label={VERDICT_COPY.countUnmeasured} />}
      </div>
      <p className="ds-verdict__disclaimer">{VERDICT_COPY.disclaimer}</p>
    </div>
  );
}
