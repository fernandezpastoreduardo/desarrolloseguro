import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DIMENSION_SUMMARY_ITEMS } from "./dimension-summary-model.js";
import "./dimension-summary.scss";

/**
 * Resumen «Notas por partes» (UI-22): las dimensiones con su estado estático «Previsto» o «Próximamente». No recibe datos, no
 * pinta cifras y no depende de si la nota global existe. El anillo discontinuo es decorativo; el nombre y el estado
 * son texto visible y el separador de lectores de pantalla deja el nombre accesible en «Privacidad: próximamente» o «Seguridad: previsto».
 */
export function DimensionSummaryBlock() {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  return (
    <section className="ds-dimension-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="ds-dimension-summary__title">{DIMENSION_SUMMARY_COPY.title}</h3>
      <p className="ds-dimension-summary__subtitle">{DIMENSION_SUMMARY_COPY.subtitle}</p>
      <p className="ds-dimension-summary__sentence">{DIMENSION_SUMMARY_COPY.sentence}</p>
      <ul className="ds-dimension-summary__list">
        {DIMENSION_SUMMARY_ITEMS.map((item) => (
          <li key={item.key} className="ds-dimension-summary__item" data-dimension={item.key}>
            <span className="ds-dimension-summary__name">{item.name}</span>
            <span className="ds-dimension-summary__separator">{DIMENSION_SUMMARY_COPY.screenReaderSeparator}</span>
            <svg className="ds-dimension-summary__ring" viewBox="0 0 84 84" aria-hidden="true" focusable="false">
              <circle cx="42" cy="42" r="32" />
            </svg>
            <span className="ds-dimension-summary__state">{DIMENSION_SUMMARY_COPY.stateLabels[item.status]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
