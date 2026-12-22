import { PERFORMANCE_COPY, PERFORMANCE_APPROVED_COPY } from "../../copy/performance-copy.js";
import type { PerformanceComparisonRow } from "./performance-presenter.js";
import { PerformanceProfileIcon } from "./performance-profile-icon.js";

const TITLE_ID = `${PERFORMANCE_COPY.id}-comparison-title`;

/**
 * Barras de móvil y escritorio, lado a lado. Cada cifra va también en texto (con el nombre del perfil), así que la
 * barra es decoración y no depende del color. En cada métrica, móvil y escritorio comparten escala (origen en cero, sin umbrales).
 */
export function PerformanceComparison({ rows }: { rows: readonly PerformanceComparisonRow[] }) {
  return (
    <section className="ds-performance__comparison" aria-labelledby={TITLE_ID}>
      <h3 id={TITLE_ID} className="ds-performance__comparison-title">{PERFORMANCE_APPROVED_COPY.comparisonTitle}</h3>
      <ul className="ds-performance__comparison-list">
        {rows.map((row) => (
          <li key={row.key} className="ds-performance__comparison-row" data-metric={row.key}>
            <span className="ds-performance__comparison-label">{row.label}</span>
            <ul className="ds-performance__bars">
              {row.bars.map((bar) => (
                <li key={bar.profile} className="ds-performance__bar" data-profile={bar.profile}>
                  <PerformanceProfileIcon profile={bar.profile} />
                  <span className="ds-performance__bar-track" aria-hidden="true">
                    <span className="ds-performance__bar-fill" style={{ width: `${bar.percent}%` }} />
                  </span>
                  <span className="ds-performance__bar-value">
                    <span className="ds-performance__sr">{bar.name}: </span>
                    {bar.text}
                  </span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="ds-performance__scale-note">{PERFORMANCE_APPROVED_COPY.scaleNote}</p>
    </section>
  );
}
