import { LUNA_VISION_HEADING, LUNA_VISION_METHOD_LABEL, lunaVisionMethodLine } from "../../copy/luna-vision-copy.js";
import { NO_NOTICE_SPECIFIC_DISCLAIMER } from "../../copy/no-notice-copy.js";
import type { MethodModel } from "./method-model.js";

/** Línea de método y descargo del reconocimiento visual. Solo se pinta si el informe trae el dato de Luna. */
export function MethodVisualRecognition({ visualRecognition }: Pick<MethodModel, "visualRecognition">) {
  if (visualRecognition === null) return null;
  return (
    <>
      <h3 className="ds-method__heading">{LUNA_VISION_HEADING}</h3>
      <p><b>{LUNA_VISION_METHOD_LABEL}</b> {lunaVisionMethodLine(visualRecognition.criteriaVersion)}.</p>
      {NO_NOTICE_SPECIFIC_DISCLAIMER.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
    </>
  );
}
