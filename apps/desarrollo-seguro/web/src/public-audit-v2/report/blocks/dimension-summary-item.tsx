import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { ScoreRing } from "../../ui/score-ring.js";
import type { DimensionRowState, DimensionSummaryItem } from "./dimension-summary-model.js";

/** Texto del estado de una fila sin cifra; con cifra el anillo lo comunica. */
function stateText(state: Exclude<DimensionRowState, { kind: "scored" }>): string {
  switch (state.kind) {
    case "not_applicable": return DIMENSION_SUMMARY_COPY.published.notApplicable;
    case "not_evaluated": return DIMENSION_SUMMARY_COPY.published.notEvaluated;
    default: return DIMENSION_SUMMARY_COPY.stateLabels[state.kind];
  }
}

/**
 * Una dimensión del resumen. Con nota: anillo de nota reutilizado (nombre accesible «Privacidad: 85 de 100»; el nombre
 * visible queda como texto). Sin nota: anillo discontinuo decorativo y estado en texto; nunca un cero ni un anillo lleno.
 */
export function DimensionSummaryRow({ item, state }: { item: DimensionSummaryItem; state: DimensionRowState }) {
  return (
    <li className="ds-dimension-summary__item" data-dimension={item.key} data-state={state.kind === "soon" || state.kind === "planned" ? undefined : state.kind}>
      <span className="ds-dimension-summary__name">{item.name}</span>
      {state.kind !== "soon" && state.kind !== "planned" && (
        <span className="ds-dimension-summary__status">{DIMENSION_SUMMARY_COPY.statusLabels[state.kind]}</span>
      )}
      {state.kind === "scored"
        ? <ScoreRing score={state.score} label={item.name} size="sm" />
        : (
          <>
            <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
            <svg className="ds-dimension-summary__ring" viewBox="0 0 84 84" aria-hidden="true" focusable="false">
              <circle cx="42" cy="42" r="32" />
            </svg>
            <span className="ds-dimension-summary__state">{stateText(state)}</span>
          </>
        )}
    </li>
  );
}
