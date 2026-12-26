import { LUNA_VISION_BRIEF_DISCLAIMER } from "../../copy/luna-vision-copy.js";
import { METHOD_COPY } from "../../copy/method-copy.js";
import { VERDICT_COPY } from "../../copy/verdict-copy.js";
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

/**
 * Bloque «Cómo se hizo» (UI-14b): el recorrido técnico va en un plegable cerrado. Con la fila de Luna, el descargo breve
 * del reconocimiento visual (dictamen n.º 19, B3 nivel 1) queda siempre visible, fuera del plegable.
 */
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
    >
      {model.destination?.kind === "final" && (
        <p>Destino final observado: <strong>{model.destination.hostname}</strong>. Pertenece a este mismo informe.</p>
      )}
      {model.destination?.kind === "unknown" && <p>No se pudo determinar el destino final de forma suficiente.</p>}
      <p>{VERDICT_COPY.unmeasuredSentence}</p>
      {model.twoStorageFactsNote === null ? null : <p>{model.twoStorageFactsNote}</p>}
      {model.visualRecognition ? <p className="ds-method__brief-disclaimer">{LUNA_VISION_BRIEF_DISCLAIMER}</p> : null}
    </ReportBlock>
  );
}
