import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DimensionSummaryRow } from "./dimension-summary-item.js";
import {
  DIMENSION_SUMMARY_ITEMS,
  resolveDimensionRowState,
  type AccessibilityCardState,
  type PublishedDimensions,
} from "./dimension-summary-model.js";
import "./dimension-summary.scss";

/**
 * Resumen «Notas por partes». Sin `dimensions` (informes anteriores, bandera de publicación apagada o cifra oculta por
 * el aviso provisional) es el resumen estático de UI-22: todas «Próximamente» o «Previsto», sin cifras. Con `dimensions`
 * pinta la nota de privacidad, cumplimiento legal y rendimiento; seguridad y transparencia siguen igual.
 * Con `accessibility` (ACC1) la fila de accesibilidad muestra «Medida», «No evaluada» o «No aplica», sin cifra.
 */
export function DimensionSummaryBlock({
  dimensions = null,
  accessibility,
}: {
  dimensions?: PublishedDimensions | null;
  accessibility?: AccessibilityCardState;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  const published = dimensions !== null;
  return (
    <section className="ds-dimension-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="ds-dimension-summary__title">{DIMENSION_SUMMARY_COPY.title}</h3>
      <p className="ds-dimension-summary__subtitle">
        {published ? DIMENSION_SUMMARY_COPY.published.subtitle : DIMENSION_SUMMARY_COPY.subtitle}
      </p>
      <p className="ds-dimension-summary__sentence">
        {published ? DIMENSION_SUMMARY_COPY.published.sentence : DIMENSION_SUMMARY_COPY.sentence}
      </p>
      <ul className="ds-dimension-summary__list">
        {DIMENSION_SUMMARY_ITEMS.map((item) => (
          <DimensionSummaryRow key={item.key} item={item} state={resolveDimensionRowState(item, dimensions, accessibility)} />
        ))}
      </ul>
    </section>
  );
}
