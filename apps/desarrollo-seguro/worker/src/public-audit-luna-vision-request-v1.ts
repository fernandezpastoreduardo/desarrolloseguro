import {
  PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
  type PublicAuditLunaVisionInputV1,
} from "@desarrolloseguro/core";
import { PUBLIC_AUDIT_LUNA_VISION_INSTRUCTIONS_V1 } from "./public-audit-luna-vision-instructions-v1.js";

/** Tope de salida fijado por la spec (sección 9, decisión P10). */
export const PUBLIC_AUDIT_LUNA_VISION_MAX_OUTPUT_TOKENS_V1 = 1_024;

/**
 * Cuerpo de la petición Responses para una carga: instrucciones fijas, un mensaje de usuario con el marcador de formato
 * y las tres capturas en orden, cada una precedida por su identificador. Sin herramientas, sin estado previo y con
 * `store: false`. Recibe una entrada ya validada por el parser de core.
 */
export function buildPublicAuditLunaVisionRequestBodyV1(input: PublicAuditLunaVisionInputV1): string {
  const content = [
    {
      type: "input_text",
      text: JSON.stringify({
        outputFormat: "JSON",
        schemaVersion: input.schemaVersion,
        criteriaVersion: input.criteriaVersion,
        viewport: input.viewport,
        captureIds: input.captures.map((capture) => capture.captureId),
      }),
    },
    ...input.captures.flatMap((capture) => [
      { type: "input_text", text: `captureId: ${capture.captureId}` },
      { type: "input_image", image_url: capture.imageJpeg },
    ]),
  ];
  return JSON.stringify({
    model: PUBLIC_AUDIT_LUNA_VISION_MODEL_ID_V1,
    instructions: PUBLIC_AUDIT_LUNA_VISION_INSTRUCTIONS_V1,
    input: [{ role: "user", content }],
    max_output_tokens: PUBLIC_AUDIT_LUNA_VISION_MAX_OUTPUT_TOKENS_V1,
    store: false,
    text: { format: { type: "json_object" } },
  });
}
