import { DIMENSION_MISSING_COPY } from "../../copy/dimension-missing-copy.js";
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
import type { DimensionGrouping } from "./dimension-grouping-presenter.js";
import type { SecurityCardState } from "./security-dimension-model.js";
import { SecurityDimensionRow } from "./security-dimension-row.js";
import "./dimension-summary.scss";

/**
 * Resumen «Notas por partes». Sin `dimensions` (informes anteriores, bandera de publicación apagada o cifra oculta por
 * el aviso provisional) es el resumen estático de UI-22: todas «Próximamente» o «Previsto», sin cifras ni grupos. Con
 * `grouping` separa las filas que puntúan de las que aún no; la pertenencia la decide el presentador.
 * Con `security` la fila de seguridad muestra su estado (spec public-audit-v2-security-dimension-view.md).
 */
export function DimensionSummaryBlock({ dimensions = null, note = null, missingReasons = [], security = null, accessibility, transparency, results = {}, grouping = null }: {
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
  grouping?: DimensionGrouping | null;
}) {
  const titleId = `ds-dimension-summary-${useId().replace(/:/g, "")}`;
  // Con una cifra de seguridad, la frase «Todavía no calculamos puntuaciones independientes» dejaría de ser cierta.
  const published = dimensions !== null || security !== null;
  const rows = DIMENSION_SUMMARY_ITEMS.map((item) => {
    const extra = grouping?.extraScores[item.key];
    const state: DimensionRowState = extra === undefined
      ? resolveDimensionRowState(item, dimensions, accessibility, transparency)
      : { kind: "scored", score: extra };
    return { item, state };
  });
  type Row = (typeof rows)[number];
  const privacyScored = dimensions?.privacy.status === "scored";
  const unscoredPaid = missingReasons.find((reason) => reason.endsWith(DIMENSION_MISSING_COPY.paidRejectNoScore));
  const privacyNote = privacyScored ? DIMENSION_SUMMARY_COPY.published.privacyScope : unscoredPaid ?? null;
  const render = ({ item, state }: Row) => (item.key === "security" && security !== null
    ? <SecurityDimensionRow key={item.key} item={item} state={security} />
    : <DimensionSummaryRow key={item.key} item={item} state={state} details={results[item.key]}
        note={item.key === "privacy" ? privacyNote : null} />);
  const grouped = published && grouping !== null;
  const scoring = grouped ? rows.filter(({ item }) => grouping.scoring.has(item.key)) : rows;
  const rest = grouped ? rows.filter(({ item }) => !grouping.scoring.has(item.key)) : [];
  return (
    <section className="ds-dimension-summary" aria-labelledby={titleId}>
      <h3 id={titleId} className="ds-dimension-summary__title">{DIMENSION_SUMMARY_COPY.title}</h3>
      <p className="ds-dimension-summary__subtitle">
        {published ? DIMENSION_SUMMARY_COPY.published.subtitle : DIMENSION_SUMMARY_COPY.subtitle}
      </p>
      <p className="ds-dimension-summary__sentence">
        {published ? DIMENSION_SUMMARY_COPY.published.sentence : DIMENSION_SUMMARY_COPY.sentence}
      </p>
      <ul className="ds-dimension-summary__list">{scoring.map(render)}</ul>
      {rest.length > 0 && (
        <>
          <h4 className="ds-dimension-summary__group">{DIMENSION_SUMMARY_COPY.notScoringHeading}</h4>
          <ul className="ds-dimension-summary__list" aria-label={DIMENSION_SUMMARY_COPY.notScoringHeading}>{rest.map(render)}</ul>
        </>
      )}
      {missingReasons.filter((reason) => reason !== unscoredPaid).map((reason) => <p key={reason} className="ds-dimension-summary__sentence">{reason}</p>)}
      {published && note !== null ? <p className="ds-dimension-summary__sentence">{note}</p> : null}
    </section>
  );
}
