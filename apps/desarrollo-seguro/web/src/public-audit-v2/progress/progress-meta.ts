import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { formatClock, formatElapsed } from "./progress-clock.js";
import type { ProgressView } from "./progress-presenter.js";

export const QUEUED_META = "Esperando turno · no hay nada que hacer, puedes cerrar esta pestaña y volver con el mismo enlace";

/** Línea de tiempos de la cabecera. Sin estimaciones: solo lo que ya ocurrió. */
export function buildProgressMeta(view: ProgressView, tracking: PublicAuditV2Tracking, timeZone?: string): string {
  if (view.startedAt === null) return QUEUED_META;
  const started = `Empezó a las ${formatClock(view.startedAt, timeZone)}`;
  if (view.finishedAt !== null) {
    const finished = `${started} · terminó a las ${formatClock(view.finishedAt, timeZone)}`;
    return view.elapsedMs === null ? finished : `${finished} · duró ${formatElapsed(view.elapsedMs)}`;
  }
  if (tracking !== "active" || view.elapsedMs === null) return started;
  return `${started} · lleva ${formatElapsed(view.elapsedMs)}`;
}
