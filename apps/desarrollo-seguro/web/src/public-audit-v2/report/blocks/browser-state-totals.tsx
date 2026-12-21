import { MetricTile } from "../../ui/metric-tile.js";
import type { BrowserStateCounts } from "./browser-state-presenter.js";

/** Totales observados en una fase: una ficha por tipo de elemento. */
export function BrowserStateTotals({ counts }: { counts: BrowserStateCounts }) {
  return (
    <div className="ds-browser-state__totals" role="list" aria-label="Totales observados">
      <MetricTile role="listitem" state="measured" value={String(counts.cookies)} label="Cookies" />
      <MetricTile role="listitem" state="measured" value={String(counts.storageKeys)} label="Claves de almacenamiento" />
      <MetricTile role="listitem" state="measured" value={String(counts.requests)} label="Peticiones a terceros" />
    </div>
  );
}
