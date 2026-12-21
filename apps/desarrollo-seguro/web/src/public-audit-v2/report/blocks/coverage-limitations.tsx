import { COVERAGE_COPY } from "../../copy/coverage-copy.js";
import type { CoverageModel } from "./coverage-model.js";

/** Límites conocidos y aviso de alcance: textos literales, sin cambios respecto de la versión anterior. */
export function CoverageLimitations({ limitations }: { limitations: CoverageModel["limitations"] }) {
  return (
    <>
      <h3>{COVERAGE_COPY.limitationsHeading}</h3>
      {limitations.length === 0
        ? <p>{COVERAGE_COPY.noLimitations}</p>
        : (
          <ul className="ds-coverage__limitations">
            {limitations.map(({ key, label, scope }) => (
              <li key={key}>
                {label}
                {scope && <p className="ds-coverage__scope">Alcance: {scope}.</p>}
              </li>
            ))}
          </ul>
        )}
      <p className="ds-coverage__disclaimer">{COVERAGE_COPY.disclaimer}</p>
    </>
  );
}
