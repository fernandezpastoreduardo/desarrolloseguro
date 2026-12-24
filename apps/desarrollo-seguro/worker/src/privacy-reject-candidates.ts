import type { ConsentControl } from "./privacy-consent-controls.js";

/**
 * Recuento de candidatos a control de rechazo en la primera capa de un flujo (spec
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-observation-counters.md`). Solo cuenta clases `reject`; no
 * conserva etiquetas ni identificadores. Función pura.
 */
export function countRejectCandidates(controls: ReadonlyArray<Pick<ConsentControl, "kind">>): number {
  return controls.filter((control) => control.kind === "reject").length;
}
