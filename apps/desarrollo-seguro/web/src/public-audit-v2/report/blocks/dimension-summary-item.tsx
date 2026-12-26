import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { ScoreRing } from "../../ui/score-ring.js";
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
 * Una dimensión del resumen. Con nota: anillo de nota reutilizado (nombre accesible «Privacidad: 85 de 100»; el nombre
 * visible queda como texto). Sin nota: anillo discontinuo decorativo y estado en texto; nunca un cero ni un anillo lleno.
 * De peso cero con medición: sin anillo; «No puntúa en esta versión» y `details` con lo que salió.
 */
export function DimensionSummaryRow({ item, state, compact = false, details = [] }: {
  item: DimensionSummaryItem;
  state: DimensionRowState;
  compact?: boolean;
  details?: readonly string[];
}) {
  if (compact && state.kind !== "scored") {
    return (
      <li className="ds-dimension-summary__pill" data-dimension={item.key}>
        <span className="ds-dimension-summary__name">{item.name}</span>
        <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
        <span className="ds-dimension-summary__state">{stateText(item, state)}</span>
      </li>
    );
  }
  return (
    <li className="ds-dimension-summary__item" data-dimension={item.key} data-unscored={isUnscored(item, state) || undefined} data-state={state.kind === "soon" || state.kind === "planned" ? undefined : state.kind}>
      <span className="ds-dimension-summary__name">{item.name}</span>
      {state.kind === "scored"
        ? <ScoreRing score={state.score} label={item.name} size="sm" />
        : (
          <>
            <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
            {isUnscored(item, state) ? null : (
              <svg className="ds-dimension-summary__ring" viewBox="0 0 84 84" aria-hidden="true" focusable="false">
                <circle cx="42" cy="42" r="32" />
              </svg>
            )}
            <span className="ds-dimension-summary__state">{stateText(item, state)}</span>
            {isUnscored(item, state)
              ? details.map((line) => <span key={line} className="ds-dimension-summary__result">{line}</span>)
              : null}
          </>
        )}
    </li>
  );
}
