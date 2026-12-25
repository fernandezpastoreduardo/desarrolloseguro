import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DimensionSummaryRow } from "./dimension-summary-item.js";
import { DIMENSION_SUMMARY_ITEMS, resolveDimensionRowState, type PublishedDimensions } from "./dimension-summary-model.js";
import type { SecurityCardState } from "./security-dimension-model.js";
import { SecurityDimensionRow } from "./security-dimension-row.js";
import "./dimension-summary.scss";

/**
 * Resumen «Notas por partes». Sin `dimensions` (informes anteriores, bandera de publicación apagada o cifra oculta por
 * el aviso provisional) es el resumen estático de UI-22: todas «Próximamente» o «Previsto», sin cifras. Con `dimensions`
 * pinta la nota de privacidad, cumplimiento legal y rendimiento; accesibilidad y transparencia siguen igual.
 * Con `security` la fila de seguridad muestra su estado (spec public-audit-v2-security-dimension-view.md).
 */
export function DimensionSummaryBlock({
  dimensions = null,
  security = null,
  note = null,
}: {
  dimensions?: PublishedDimensions | null;
  security?: SecurityCardState | null;
  /** Explicación de por qué restan dos hechos; solo con cifras publicadas. */
  note?: string | null;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  // Con una cifra de seguridad, la frase «Todavía no calculamos puntuaciones independientes» dejaría de ser cierta.
  const published = dimensions !== null || security !== null;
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
        {DIMENSION_SUMMARY_ITEMS.map((item) => (item.key === "security" && security !== null
          ? <SecurityDimensionRow key={item.key} item={item} state={security} />
          : <DimensionSummaryRow key={item.key} item={item} state={resolveDimensionRowState(item, dimensions)} />
        ))}
      </ul>
      {published && note !== null ? <p className="ds-dimension-summary__sentence">{note}</p> : null}
    </section>
  );
}
