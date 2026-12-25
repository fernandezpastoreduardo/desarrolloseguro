import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { describeQueueAhead } from "./progress-copy.js";
import { findCurrentStep, type ProgressView } from "./progress-presenter.js";

/**
 * Texto de la región aria-live. Solo depende del estado y del paso, así que no cambia en cada sondeo y el lector de
 * pantalla no repite nada. En cola añade el número de análisis por delante: solo se anuncia cuando cambia.
 */
export function buildProgressAnnouncement(view: ProgressView, tracking: PublicAuditV2Tracking): string {
  const parts = [`${view.hostname}: ${view.stateLabel}.`];
  const current = findCurrentStep(view.steps);
  if (current !== null) {
    const position = view.steps.findIndex((step) => step.stage === current.stage) + 1;
    parts.push(`Paso ${position} de ${view.steps.length}: ${current.name}, ${current.statusLabel.toLowerCase()}.`);
  }
  // En cola cambia el número, no el texto del estado: así el lector anuncia cada cambio y no repite el mismo.
  const queue = view.state === "queued" ? describeQueueAhead(view.queueAhead) : null;
  if (queue !== null) parts.push(queue);
  if (tracking === "stopped") parts.push("Se detuvo el seguimiento automático.");
  return parts.join(" ");
}
