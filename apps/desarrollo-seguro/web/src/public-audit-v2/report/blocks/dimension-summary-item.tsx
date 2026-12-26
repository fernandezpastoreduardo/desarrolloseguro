import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { DimensionScoreValue } from "./dimension-score-value.js";
import type { DimensionRowState, DimensionSummaryItem } from "./dimension-summary-model.js";

/** Fila de peso cero cuyo informe trae medición: sin anillo, dice que no puntúa. */
function isUnscored(item: DimensionSummaryItem, { kind }: DimensionRowState): boolean {
  return item.zeroWeight === true && (kind === "measured" || kind === "incomplete" || kind === "not_evaluated" || kind === "not_applicable");
}

/** Texto del estado de una fila sin cifra; con cifra el anillo lo comunica. */
function stateText(item: DimensionSummaryItem, state: Exclude<DimensionRowState, { kind: "scored" }>): string {
  if (isUnscored(item, state)) return DIMENSION_SUMMARY_COPY.unscored.state;
  switch (state.kind) {
    case "not_applicable": return DIMENSION_SUMMARY_COPY.published.notApplicable;
    case "not_evaluated": return DIMENSION_SUMMARY_COPY.published.notEvaluated;
    case "measured": throw new Error(`Fila con nota sin cifra: ${item.key}.`);
    case "incomplete": return REPORT_STATE_COPY.incomplete.label;
    default: return DIMENSION_SUMMARY_COPY.stateLabels[state.kind];
  }
}

/**
 * Fila de una dimensión. Con nota: cifra y barra. Sin nota: el estado en texto, nunca una barra ni un cero. De peso cero
 * con medición: «No puntúa en esta versión» y `details` con lo que salió.
 */
export function DimensionSummaryRow({ item, state, details = [], note = null }: {
  item: DimensionSummaryItem;
  state: DimensionRowState;
  details?: readonly string[];
  /** Alcance de la cifra, junto a su parte. */
  note?: string | null;
}) {
  return (
    <li className="ds-dimension-summary__item" data-dimension={item.key} data-unscored={isUnscored(item, state) || undefined} data-state={state.kind === "soon" || state.kind === "planned" ? undefined : state.kind}>
      <span className="ds-dimension-summary__name">{item.name}</span>
      <span className="ds-dimension-summary__hidden">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
      {state.kind === "scored"
        ? <DimensionScoreValue score={state.score} />
        : <span className="ds-dimension-summary__state">{stateText(item, state)}</span>}
      {state.kind !== "scored" && isUnscored(item, state)
        ? details.map((line) => <span key={line} className="ds-dimension-summary__result">{line}</span>)
        : null}
      {note === null ? null : <span className="ds-dimension-summary__note">{note}</span>}
    </li>
  );
}
