import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { findCurrentStep, type ProgressView } from "./progress-presenter.js";

/**
 * Texto de la región aria-live. Solo depende del estado y del paso, así que no cambia en cada sondeo y el lector de
 * pantalla no repite nada.
 */
export function buildProgressAnnouncement(view: ProgressView, tracking: PublicAuditV2Tracking): string {
  const parts = [`${view.hostname}: ${view.stateLabel}.`];
  const current = findCurrentStep(view.steps);
  if (current !== null) {
    const position = view.steps.findIndex((step) => step.stage === current.stage) + 1;
    parts.push(`Paso ${position} de ${view.steps.length}: ${current.name}, ${current.statusLabel.toLowerCase()}.`);
  }
  if (tracking === "stopped") parts.push("Se detuvo el seguimiento automático.");
  return parts.join(" ");
}
