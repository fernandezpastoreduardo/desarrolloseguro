import { PERFORMANCE_RATING_NOTE, PERFORMANCE_RATING_SOURCES, PERFORMANCE_RATING_SOURCES_LABEL } from "../../copy/performance-rating-copy.js";
import { PERFORMANCE_APPROVED_COPY, PERFORMANCE_COPY } from "../../copy/performance-copy.js";
import { REPORT_STATE_COPY } from "../../copy/report-state-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import type { PerformanceModel } from "./performance-presenter.js";
import { PerformanceProfileCard } from "./performance-profile-card.js";
import { PerformanceTechnical } from "./performance-technical.js";
import "./performance.scss";

/**
 * Bloque «Cuánto tarda en cargar» (F1, orden 100, registrado en F1b). Cifras por perfil con unidad, valoradas con los umbrales públicos de
 * umbrales públicos de web.dev y Lighthouse (decisión del desarrollador, 2026-12-25, sustituye a «sin umbrales», Q2) y valores crudos en el detalle técnico. Móvil y escritorio
 * se presentan una sola vez (sin comparativa que repita las cifras). Textos de base: dictamen n.º 18.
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
        <p className="ds-performance__rating-note">
          {PERFORMANCE_RATING_NOTE} {PERFORMANCE_RATING_SOURCES_LABEL}
          {PERFORMANCE_RATING_SOURCES.map(({ key, label, href }) => <span key={key}> <a href={href} rel="noreferrer">{label}</a></span>)}
        </p>
        {model.state === "incomplete" ? <p className="ds-performance__state-note">{REPORT_STATE_COPY.incomplete.explanation}</p> : null}
        <div className="ds-performance__profiles">
          {model.profiles.map((profile) => <PerformanceProfileCard key={profile.profile} profile={profile} />)}
        </div>
      </div>
    </ReportBlock>
  );
}
