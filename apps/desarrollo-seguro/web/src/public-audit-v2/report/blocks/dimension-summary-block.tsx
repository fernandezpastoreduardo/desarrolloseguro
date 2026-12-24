import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DimensionSummaryRow } from "./dimension-summary-item.js";
import { resolveDimensionRowState, visibleDimensionItems, type DimensionCauses, type PublishedDimensions } from "./dimension-summary-model.js";
import "./dimension-summary.scss";

/**
 * Resumen «Notas por partes» (spec de UI 6.4). Sin `dimensions` (informes anteriores, bandera de publicación apagada o
 * cifra oculta por el aviso provisional) solo lista las dimensiones que aún no existen, sin frase de cálculo.
 */
export function DimensionSummaryBlock({ dimensions = null, followsProvisionalRule = true, causes = {} }: {
  dimensions?: PublishedDimensions | null;
  /** `false` si el informe contradice la regla vigente: conserva el explicativo anterior. */
  followsProvisionalRule?: boolean;
  causes?: DimensionCauses;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  const published = dimensions !== null;
  const publishedSentence = followsProvisionalRule
    ? DIMENSION_SUMMARY_COPY.published.sentence
    : DIMENSION_SUMMARY_COPY.published.previousSentence;
  return (
    <section className="ds-dimension-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="ds-dimension-summary__title">{DIMENSION_SUMMARY_COPY.title}</h3>
      <p className="ds-dimension-summary__subtitle">
        {published ? DIMENSION_SUMMARY_COPY.published.subtitle : DIMENSION_SUMMARY_COPY.subtitle}
      </p>
      {published && <p className="ds-dimension-summary__sentence">{publishedSentence}</p>}
      <ul className="ds-dimension-summary__list">
        {visibleDimensionItems(dimensions).map((item) => (
          <DimensionSummaryRow
            key={item.key}
            item={item}
            state={resolveDimensionRowState(item, dimensions)}
            causes={item.publishedKey === undefined ? undefined : causes[item.publishedKey]}
          />
        ))}
      </ul>
    </section>
  );
}
