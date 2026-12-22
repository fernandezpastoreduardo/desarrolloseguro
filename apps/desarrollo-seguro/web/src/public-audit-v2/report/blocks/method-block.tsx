import { METHOD_COPY } from "../../copy/method-copy.js";
import { Pictogram } from "../../ui/pictogram.js";
import { ReportBlock } from "../../ui/report-block.js";
import { TechnicalDetails } from "../../ui/technical-details.js";
import { MethodNavigation } from "./method-navigation.js";
import type { MethodModel } from "./method-model.js";
import { MethodRedirects } from "./method-redirects.js";
import { MethodTimeline } from "./method-timeline.js";
import { MethodVersions } from "./method-versions.js";
import { MethodVisualRecognition } from "./method-visual-recognition.js";
import "./method-block.scss";

/** Bloque «Cómo se hizo» (UI-14b): todo el recorrido técnico va en un plegable cerrado. */
export function MethodBlock({ model }: { model: MethodModel }) {
  return (
    <ReportBlock
      id="method"
      eyebrow={METHOD_COPY.eyebrow}
      title={METHOD_COPY.title}
      meaning={METHOD_COPY.meaning}
      pictogram={<Pictogram name="assemble" />}
      technical={(
        <TechnicalDetails summary={METHOD_COPY.technicalSummary}>
          <MethodTimeline interval={model.interval} stages={model.stages} />
          <MethodRedirects redirects={model.redirects} />
          {model.navigation && <MethodNavigation events={model.navigation} />}
          <MethodVersions versions={model.versions} />
          <MethodVisualRecognition visualRecognition={model.visualRecognition} />
        </TechnicalDetails>
      )}
    />
  );
}
