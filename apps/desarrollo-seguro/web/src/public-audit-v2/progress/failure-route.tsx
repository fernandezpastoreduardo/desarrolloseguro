import { ANALYSIS_FAILURE_COPY } from "../copy/analysis-failure-copy.js";
import type { FailureStep, FailureStepStatus } from "./failure-presenter.js";
import { ProgressGlyph, type ProgressGlyphName } from "./progress-glyph.js";
import { STAGE_GLYPHS } from "./progress-visuals.js";
import "./failure-route.scss";

const STATUS_GLYPHS: Readonly<Record<FailureStepStatus, ProgressGlyphName>> = {
  passed: "check", broken: "warn", unreached: "dash", unknown: "dash",
};

/**
 * Recorrido del análisis como una línea con siete nodos. El tramo que llega a cada nodo es continuo hasta la última
 * fase superada, está roto en la fallida y discontinuo después. El dibujo es decorativo: el estado va en texto.
 */
export function FailureRoute({ steps }: { steps: readonly FailureStep[] }) {
  return (
    <section className="ds-failure-route" aria-labelledby="ds-failure-route-title">
      <h2 id="ds-failure-route-title">{ANALYSIS_FAILURE_COPY.routeTitle}</h2>
      <ol className="ds-failure-route__list">
        {steps.map((step) => (
          <li key={step.stage} className={`ds-failure-route__step ds-failure-route__step--${step.status}`} data-stage={step.stage}>
            <span className="ds-failure-route__link" aria-hidden="true">
              {/* El corte: dos extremos separados de la línea. */}
              {step.status === "broken" && <><i /><i /></>}
            </span>
            <span className="ds-failure-route__node">
              <ProgressGlyph name={STAGE_GLYPHS[step.stage]} />
            </span>
            <span className="ds-failure-route__text">
              <strong>{step.name}</strong>
              <span className="ds-failure-route__status"><ProgressGlyph name={STATUS_GLYPHS[step.status]} />{step.statusLabel}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
