import { ANALYSIS_FAILURE_COPY as COPY } from "../copy/analysis-failure-copy.js";
import { FailureActions, type FailureActionsProps } from "./failure-actions.js";
import type { FailureView } from "./failure-presenter.js";
import { FailureRoute } from "./failure-route.js";
import { describeRunTimes } from "./progress-meta.js";
import "./failure-view.scss";

export type FailureViewPanelProps = Pick<FailureActionsProps, "api" | "navigate"> & {
  view: FailureView;
  /** Solo en pruebas: fija la zona horaria de las horas mostradas. */
  timeZone?: string;
};

/** Sustituye a la pantalla de progreso cuando el análisis falla: qué pasó, hasta dónde llegó y qué hacer. */
export function FailureViewPanel({ view, api, navigate, timeZone }: FailureViewPanelProps) {
  const times = view.startedAt === null ? null : describeRunTimes(view.startedAt, view.finishedAt, timeZone);
  return (
    <div className="ds-failure">
      <header className="ds-failure__head">
        <p className="ds-progress__eyebrow">{COPY.eyebrow}</p>
        <h1 id="ds-audit-v2-heading">{view.title}</h1>
        <p>{COPY.lead}</p>
      </header>
      <FailureRoute steps={view.steps} />
      <div className="ds-failure__body">
        <section className="ds-failure__meaning" aria-labelledby="ds-failure-meaning-title">
          <h2 id="ds-failure-meaning-title">{view.explanationTitle}</h2>
          <p>{view.explanation}</p>
          <p className="ds-failure__result">{COPY.result}</p>
        </section>
        <FailureActions hostname={view.hostname} api={api} navigate={navigate} />
      </div>
      {times !== null && <p className="ds-progress__meta ds-failure__times">{times}</p>}
    </div>
  );
}
