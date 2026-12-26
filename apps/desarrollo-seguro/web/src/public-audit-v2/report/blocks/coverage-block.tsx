import { COVERAGE_COPY } from "../../copy/coverage-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { ReportChip } from "../../ui/report-chip.js";
import { CoverageLimitations } from "./coverage-limitations.js";
import type { CoverageModel } from "./coverage-model.js";
import "./coverage-block.scss";

/** Bloque «Qué pudimos comprobar y qué no» (UI-14b): lista medido / no medido o incompleto y límites conocidos. */
export function CoverageBlock({ model }: { model: CoverageModel }) {
  return (
    <ReportBlock
      id="coverage"
      eyebrow={COVERAGE_COPY.eyebrow}
      title={COVERAGE_COPY.title}
      state={model.state}
      pictogram={<Pictogram name="lens" />}
    >
      {/* Un recuento a cero junto a etapas medidas confunde: solo se cuenta cuando hay observaciones de controles. */}
      <p>{model.observedControlCount === 0 ? "" : `${model.observedControlCount} controles con observaciones públicas. `}{model.essentialLabel}.</p>
      <div className="ds-coverage__columns">
        <div>
          <h3>{COVERAGE_COPY.measuredHeading}</h3>
          {model.measured.length === 0
            ? <p className="ds-coverage__empty">{COVERAGE_COPY.noneMeasured}</p>
            : (
              <ul className="ds-coverage__list">
                {model.measured.map((label) => <li key={label}><ReportChip tone="ok" icon="check">{label}</ReportChip></li>)}
              </ul>
            )}
        </div>
        {model.gaps.length === 0 ? null : (
          <div>
            <h3>{COVERAGE_COPY.notMeasuredHeading}</h3>
            <ul className="ds-coverage__list">
              {model.gaps.map((gap) => (
                <li key={gap.key}>
                  <ReportChip tone={gap.tone} icon={gap.tone === "warn" ? "warn" : "dash"}>{gap.label}</ReportChip>
                  {gap.controlId && <span className="ds-coverage__control"> · Control {gap.controlId}</span>}
                  {gap.cause && <p className="ds-coverage__cause">{gap.cause}</p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {model.gaps.length === 0 && model.allStagesComplete && model.measured.length > 0 ? <p className="ds-coverage__empty">{COVERAGE_COPY.noneUnmeasured}</p> : null}
      <CoverageLimitations limitations={model.limitations} />
    </ReportBlock>
  );
}
