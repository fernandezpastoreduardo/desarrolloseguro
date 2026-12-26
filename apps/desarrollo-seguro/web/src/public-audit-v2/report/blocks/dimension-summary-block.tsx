import { useId } from "react";
import { DIMENSION_SUMMARY_COPY } from "../../copy/dimension-summary-copy.js";
import { DimensionSummaryRow } from "./dimension-summary-item.js";
import {
  DIMENSION_SUMMARY_ITEMS,
  resolveDimensionRowState,
  type AccessibilityCardState,
  type DimensionRowState,
  type PublishedDimensions,
} from "./dimension-summary-model.js";
import type { SecurityCardState } from "./security-dimension-model.js";
import { SecurityDimensionRow } from "./security-dimension-row.js";
import "./dimension-summary.scss";

/** Parte sin metodología medida todavía: con cifras publicadas se muestra en una línea compacta, no como tarjeta vacía. */
function isPending(state: DimensionRowState): boolean {
  return state.kind === "soon" || state.kind === "planned";
}

/**
 * Resumen «Notas por partes». Sin `dimensions` (informes anteriores, bandera de publicación apagada o cifra oculta por
 * el aviso provisional) es el resumen estático de UI-22: todas «Próximamente» o «Previsto», sin cifras. Con `dimensions`
 * pinta la nota de privacidad, cumplimiento legal y rendimiento; transparencia sigue igual.
 * Con `security` la fila de seguridad muestra su estado (spec public-audit-v2-security-dimension-view.md).
 * Con `accessibility` (ACC1) o `transparency` la fila dice que no puntúa, sin cifra, y lo que traiga su `results`.
 */
export function DimensionSummaryBlock({ dimensions = null, note = null, missingReasons = [], security = null, accessibility, transparency, results = {} }: {
  dimensions?: PublishedDimensions | null;
  /** Explicación de por qué restan dos hechos; solo con cifras publicadas. */
  note?: string | null;
  /** Por qué cada parte «No evaluada» lo está. */
  missingReasons?: readonly string[];
  security?: SecurityCardState | null;
  accessibility?: AccessibilityCardState;
  transparency?: AccessibilityCardState;
  /** Líneas de resultado de las filas de peso cero, por clave de dimensión. */
  results?: Readonly<Partial<Record<string, readonly string[]>>>;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  // Con una cifra de seguridad, la frase «Todavía no calculamos puntuaciones independientes» dejaría de ser cierta.
  const published = dimensions !== null || security !== null;
  const resolved = DIMENSION_SUMMARY_ITEMS.map((item) => ({ item, state: resolveDimensionRowState(item, dimensions, accessibility, transparency) }));
  type Row = (typeof resolved)[number];
  // La fila de Seguridad con dato propio nunca va a la línea de «aún no se miden».
  const pending = ({ item, state }: Row) => isPending(state) && !(item.key === "security" && security !== null);
  const card = ({ item, state }: Row) => (item.key === "security" && security !== null
    ? <SecurityDimensionRow key={item.key} item={item} state={security} />
    : <DimensionSummaryRow key={item.key} item={item} state={state} details={results[item.key]} />);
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
            {resolved.filter((row) => !pending(row)).map(card)}
          </ul>
          {resolved.some(pending) && (
            <ul className="ds-dimension-summary__pending" aria-label="Partes que aún no se miden">
              {resolved.filter(pending).map(({ item, state }) => <DimensionSummaryRow key={item.key} item={item} state={state} compact />)}
            </ul>
          )}
        </>
      ) : (
        <ul className="ds-dimension-summary__list">
          {resolved.map(card)}
        </ul>
      )}
      {dimensions?.privacy.status === "scored" ? (
        <p className="ds-dimension-summary__sentence">{DIMENSION_SUMMARY_COPY.published.privacyScope}</p>
      ) : null}
      {missingReasons.map((reason) => <p key={reason} className="ds-dimension-summary__sentence">{reason}</p>)}
      {published && note !== null ? <p className="ds-dimension-summary__sentence">{note}</p> : null}
    </section>
  );
}
