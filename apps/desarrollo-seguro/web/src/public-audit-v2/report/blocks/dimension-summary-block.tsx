import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DimensionSummaryRow } from "./dimension-summary-item.js";
import { DIMENSION_SUMMARY_ITEMS, resolveDimensionRowState, type DimensionRowState, type PublishedDimensions } from "./dimension-summary-model.js";
import "./dimension-summary.scss";

/** Parte sin metodología medida todavía: con cifras publicadas se muestra en una línea compacta, no como tarjeta vacía. */
function isPending(state: DimensionRowState): boolean {
  return state.kind === "soon" || state.kind === "planned";
}

/**
 * Resumen «Notas por partes». Sin `dimensions` (informes anteriores, bandera de publicación apagada o cifra oculta por
 * el aviso provisional) es el resumen estático de UI-22: todas «Próximamente» o «Previsto», sin cifras. Con `dimensions`
 * pinta la nota de privacidad, cumplimiento legal y rendimiento; accesibilidad, seguridad y transparencia siguen igual.
 */
export function DimensionSummaryBlock({ dimensions = null, note = null }: {
  dimensions?: PublishedDimensions | null;
  /** Explicación de por qué restan dos hechos; solo con cifras publicadas. */
  note?: string | null;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  const published = dimensions !== null;
  const resolved = DIMENSION_SUMMARY_ITEMS.map((item) => ({ item, state: resolveDimensionRowState(item, dimensions) }));
  return (
    <section className="ds-dimension-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="ds-dimension-summary__title">{DIMENSION_SUMMARY_COPY.title}</h3>
      <p className="ds-dimension-summary__subtitle">
        {published ? DIMENSION_SUMMARY_COPY.published.subtitle : DIMENSION_SUMMARY_COPY.subtitle}
      </p>
      <p className="ds-dimension-summary__sentence">
        {published ? DIMENSION_SUMMARY_COPY.published.sentence : DIMENSION_SUMMARY_COPY.sentence}
      </p>
      {published ? (
        <>
          <ul className="ds-dimension-summary__list">
            {resolved.filter(({ state }) => !isPending(state)).map(({ item, state }) => <DimensionSummaryRow key={item.key} item={item} state={state} />)}
          </ul>
          {resolved.some(({ state }) => isPending(state)) && (
            <ul className="ds-dimension-summary__pending" aria-label="Partes que aún no se miden">
              {resolved.filter(({ state }) => isPending(state)).map(({ item, state }) => <DimensionSummaryRow key={item.key} item={item} state={state} compact />)}
            </ul>
          )}
        </>
      ) : (
        <ul className="ds-dimension-summary__list">
          {resolved.map(({ item, state }) => <DimensionSummaryRow key={item.key} item={item} state={state} />)}
        </ul>
      )}
      {published && note !== null ? <p className="ds-dimension-summary__sentence">{note}</p> : null}
    </section>
  );
}
