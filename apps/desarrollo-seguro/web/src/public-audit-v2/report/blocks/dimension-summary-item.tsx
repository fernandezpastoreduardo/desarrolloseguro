import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { ChipIcon } from "../../ui/chip-icon.js";
import type { DimensionRowState, DimensionSummaryItem } from "./dimension-summary-model.js";

/** Texto del estado de una fila sin cifra. */
function stateText(state: Exclude<DimensionRowState, { kind: "scored" }>): string {
  switch (state.kind) {
    case "not_applicable": return DIMENSION_SUMMARY_COPY.published.notApplicable;
    case "not_evaluated": return DIMENSION_SUMMARY_COPY.published.notEvaluated;
    default: return DIMENSION_SUMMARY_COPY.stateLabels[state.kind];
  }
}

/** Cifra y barra proporcional. La barra es SVG para no usar estilos en línea (CSP). */
function ScoreFigure({ name, score }: { name: string; score: number }) {
  return (
    <div className="ds-dimension-summary__figure" role="img" aria-label={`${name}: ${score} ${DIMENSION_SUMMARY_COPY.scoreScale}`}>
      <span><b>{score}</b> {DIMENSION_SUMMARY_COPY.scoreScale}</span>
      <svg className="ds-dimension-summary__bar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <rect className="ds-dimension-summary__track" width="100" height="8" />
        <rect className="ds-dimension-summary__value" data-value="" width={score} height="8" />
      </svg>
    </div>
  );
}

/**
 * Una dimensión del resumen (spec de UI 6.4): medida con cifra y barra; «no evaluada» con icono propio, frase y motivo si
 * el informe lo trae; «no aplica» y las que aún no existen, solo texto. Nunca un cero ni un círculo vacío.
 */
export function DimensionSummaryRow({ item, state, causes = [] }: {
  item: DimensionSummaryItem;
  state: DimensionRowState;
  causes?: readonly string[] | undefined;
}) {
  return (
    <li className="ds-dimension-summary__item" data-dimension={item.key} data-state={state.kind === "soon" || state.kind === "planned" ? undefined : state.kind}>
      <span className="ds-dimension-summary__name">{item.name}</span>
      {(state.kind === "scored" || state.kind === "not_evaluated") && (
        <span className="ds-dimension-summary__status">{DIMENSION_SUMMARY_COPY.statusLabels[state.kind]}</span>
      )}
      {state.kind === "scored"
        ? <ScoreFigure name={item.name} score={state.score} />
        : (
          <>
            <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
            {state.kind === "not_evaluated" && (
              <span className="ds-dimension-summary__icon" aria-hidden="true"><ChipIcon name="blocked" /></span>
            )}
            <span className="ds-dimension-summary__state">{stateText(state)}</span>
            {state.kind === "not_evaluated" && causes.map((cause) => <span key={cause} className="ds-dimension-summary__cause">{cause}</span>)}
          </>
        )}
    </li>
  );
}
