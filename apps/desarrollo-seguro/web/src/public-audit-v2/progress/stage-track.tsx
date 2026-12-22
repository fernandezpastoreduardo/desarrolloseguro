import { useRef } from "react";
import { findCurrentStep, type ProgressStep } from "./progress-presenter.js";
import { ProgressGlyph } from "./progress-glyph.js";
import { STAGE_GLYPHS, stepTone, TONE_GLYPHS } from "./progress-visuals.js";
import { useFollowActiveStage } from "./use-follow-active-stage.js";
import "./stage-track.scss";

/** Los siete pasos del análisis. El estado va siempre en texto, no solo en color. */
export function StageTrack({ steps }: { steps: readonly ProgressStep[] }) {
  const current = findCurrentStep(steps);
  const trackRef = useRef<HTMLOListElement>(null);
  useFollowActiveStage(trackRef, current?.stage ?? null);
  return (
    <ol ref={trackRef} className="ds-stage-track" aria-label="Pasos del análisis">
      {steps.map((step, index) => {
        const tone = stepTone(step.status);
        return (
          <li
            key={step.stage}
            className="ds-stage-track__step"
            data-tone={tone}
            data-stage={step.stage}
            aria-current={current?.stage === step.stage ? "step" : undefined}
          >
            <span className="ds-stage-track__icon">
              <ProgressGlyph name={STAGE_GLYPHS[step.stage]} />
              {current?.stage === step.stage ? <span className="ds-stage-track__spinner" aria-hidden="true" /> : null}
            </span>
            <span className="ds-stage-track__text">
              <strong>{index + 1}. {step.name}</strong>
              <span>{step.description}</span>
            </span>
            <span className="ds-stage-track__status"><ProgressGlyph name={TONE_GLYPHS[tone]} />{step.statusLabel}</span>
          </li>
        );
      })}
    </ol>
  );
}
