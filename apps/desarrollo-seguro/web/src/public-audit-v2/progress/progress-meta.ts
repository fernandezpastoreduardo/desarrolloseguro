import type { PublicAuditV2Tracking } from "../public-audit-v2-job-tracking.js";
import { formatClock, formatElapsed } from "./progress-clock.js";
import type { ProgressView } from "./progress-presenter.js";

export const QUEUED_META = "Esperando turno · no hay nada que hacer, puedes cerrar esta pestaña y volver con el mismo enlace";

/** Línea de tiempos de la cabecera. Sin estimaciones: solo lo que ya ocurrió. */
export function buildProgressMeta(view: ProgressView, tracking: PublicAuditV2Tracking, timeZone?: string): string {
  if (view.startedAt === null) return QUEUED_META;
  const times = describeRunTimes(view.startedAt, view.finishedAt, timeZone);
  if (view.finishedAt !== null || tracking !== "active" || view.elapsedMs === null) return times;
  return `${times} · lleva ${formatElapsed(view.elapsedMs)}`;
}

/** Hora de inicio y, si ya terminó, de fin. */
export function describeRunTimes(startedAt: string, finishedAt: string | null, timeZone?: string): string {
  const started = `Empezó a las ${formatClock(startedAt, timeZone)}`;
  return finishedAt === null ? started : `${started} · terminó a las ${formatClock(finishedAt, timeZone)}`;
}
