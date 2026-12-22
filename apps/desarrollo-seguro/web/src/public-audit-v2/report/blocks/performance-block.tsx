import { PERFORMANCE_APPROVED_COPY, PERFORMANCE_COPY } from "../../copy/performance-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { PerformanceComparison } from "./performance-comparison.js";
import type { PerformanceModel } from "./performance-presenter.js";
import { PerformanceProfileCard } from "./performance-profile-card.js";
import { PerformanceTechnical } from "./performance-technical.js";
import "./performance.scss";

/**
 * Bloque «Cuánto tarda en cargar» (F1, orden 100, registrado en F1b). Cifras por perfil con unidad, comparativa solo
 * con los dos perfiles medidos y valores crudos en el detalle técnico. Sin umbrales ni nota visible (Q2); textos aprobados por el dictamen n.º 18.
 */
export function PerformanceBlock({ model }: { model: PerformanceModel }) {
  return (
    <ReportBlock
      id={PERFORMANCE_COPY.id}
      eyebrow={PERFORMANCE_COPY.eyebrow}
      title={PERFORMANCE_COPY.title}
      meaning={PERFORMANCE_COPY.meaning}
      state={model.state}
      pictogram={<Pictogram name="gauge" />}
      technical={<PerformanceTechnical technical={model.technical} />}
    >
      <div className="ds-performance">
        <p className="ds-performance__global-note">{PERFORMANCE_APPROVED_COPY.globalNote}</p>
        {model.state === "incomplete" ? <p className="ds-performance__state-note">{REPORT_STATE_COPY.incomplete.explanation}</p> : null}
        <div className="ds-performance__profiles">
          {model.profiles.map((profile) => <PerformanceProfileCard key={profile.profile} profile={profile} />)}
        </div>
        {model.comparison === null ? null : <PerformanceComparison rows={model.comparison} />}
      </div>
    </ReportBlock>
  );
}
