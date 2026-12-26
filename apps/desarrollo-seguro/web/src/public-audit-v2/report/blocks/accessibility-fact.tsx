import { ACCESSIBILITY_LAMINA_COPY } from "../../copy/accessibility-copy.js";
import { REPORT_LEVEL_LABEL } from "../../copy/report-level-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { MetricTile } from "../../ui/metric-tile.js";
import { ReportChip } from "../../ui/report-chip.js";
import { AccessibilityIcon } from "./accessibility-icons.js";
import type { AccessibilityFact } from "./accessibility-presenter.js";

/**
 * Una comprobación con algo que publicar: incidencia confirmada con su texto aprobado (chip neutro, sin icono de visto
 * bueno: Q2) o comprobación «No evaluada» (Q1). El título es un `h4`: el perfil que lo contiene es un `h3`.
 */
export function AccessibilityFactItem({ fact }: { fact: AccessibilityFact }) {
  if (fact.kind === "not-evaluated") {
    return (
      <li className="ds-accessibility__fact ds-accessibility__fact--not-evaluated" data-check={fact.code} data-fact="not-evaluated">
        <div className="ds-accessibility__fact-head">
          <span className="ds-accessibility__fact-icon"><AccessibilityIcon name={fact.code} className="ds-accessibility__glyph" /></span>
          <h4 className="ds-accessibility__fact-title">{fact.name}</h4>
          <ReportChip tone="na" icon="dash">{ACCESSIBILITY_LAMINA_COPY.notEvaluatedLabel}</ReportChip>
        </div>
        <p className="ds-accessibility__fact-text">{fact.noticeCovering ? ACCESSIBILITY_LAMINA_COPY.noticeCoveringPage : REPORT_STATE_COPY["not-measured"].explanation}</p>
        <p className="ds-accessibility__refs">Referencia técnica: {fact.criterion}</p>
      </li>
    );
  }
  return (
    <li className="ds-accessibility__fact" data-check={fact.code} data-fact="issue">
      <div className="ds-accessibility__fact-head">
        <span className="ds-accessibility__fact-icon"><AccessibilityIcon name={fact.code} className="ds-accessibility__glyph" /></span>
        <h4 className="ds-accessibility__fact-title">{fact.title}</h4>
        <ReportChip tone="na" icon="dot">{REPORT_LEVEL_LABEL["measured-fact"]}</ReportChip>
      </div>
      <p className="ds-accessibility__fact-text">{fact.text}</p>
      {fact.tiles.length === 0 ? null : (
        <div className="ds-accessibility__tiles" role="list">
          {fact.tiles.map((tile) => <MetricTile key={tile.key} role="listitem" state="measured" label={tile.label} value={tile.value} />)}
        </div>
      )}
      {fact.note === null ? null : <p className="ds-accessibility__fact-text">{fact.note}</p>}
      <p className="ds-accessibility__refs">Referencia técnica: {fact.reference}</p>
    </li>
  );
}
