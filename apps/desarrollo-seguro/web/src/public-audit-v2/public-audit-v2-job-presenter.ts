import type { PublicAuditV2Job, PublicAuditV2JobState } from "./public-audit-v2-admission-api.js";
import { buildReportHref } from "./public-audit-v2-routes.js";

export type TrackedPublicAuditV2Job = {
  hostname: string;
  jobId: string;
  state: PublicAuditV2JobState;
  job: PublicAuditV2Job | null;
  tracking: "active" | "finished" | "stopped" | "error";
  polls: number;
};

export type PublicAuditV2JobView = {
  stateLabel: string;
  detail: string | null;
  reportHref: string | null;
  canResume: boolean;
};

const STATE_LABELS: Record<PublicAuditV2JobState, string> = {
  queued: "En cola",
  running: "En curso",
  complete: "Completado",
  incomplete: "Terminado con cobertura parcial",
  failed: "Fallido",
};

const STAGE_LABELS: Record<NonNullable<PublicAuditV2Job["progress"]>["stage"], string> = {
  target_resolution: "Resolviendo el dominio",
  navigation: "Navegando por el sitio",
  capture: "Capturando el tráfico",
  consent: "Comprobando el consentimiento",
  deterministic_checks: "Ejecutando las mediciones deterministas",
  luna_analysis: "Interpretando la evidencia",
  assembly: "Montando el informe",
};

const ERROR_LABELS: Record<NonNullable<PublicAuditV2Job["errorCode"]>, string> = {
  capture_failed: "No se pudo capturar el sitio.",
  consent_incomplete: "No se pudo completar la comprobación del consentimiento.",
  deterministic_check_failed: "Una medición esencial no terminó.",
  luna_unavailable: "La interpretación de la evidencia no estuvo disponible.",
  report_validation_failed: "El informe no superó su validación y no se publicó.",
  persistence_failed: "No se pudo guardar el informe.",
  lease_expired: "El análisis se interrumpió antes de terminar.",
};

export function presentPublicAuditV2Job(tracked: TrackedPublicAuditV2Job): PublicAuditV2JobView {
  const { job } = tracked;
  const stateLabel = STATE_LABELS[job?.state ?? tracked.state];
  const canResume = tracked.tracking === "stopped";
  if (tracked.tracking === "error") {
    return { stateLabel, detail: "No se pudo comprobar el estado de este análisis.", reportHref: null, canResume: false };
  }
  if (job === null) return { stateLabel, detail: null, reportHref: null, canResume };
  if (job.state === "running" && job.progress !== null) {
    return { stateLabel, detail: STAGE_LABELS[job.progress.stage], reportHref: null, canResume };
  }
  if ((job.state === "complete" || job.state === "incomplete") && job.reportId !== null) {
    return { stateLabel, detail: null, reportHref: buildReportHref(job.reportId, job.hostname), canResume: false };
  }
  if (job.state === "failed" && job.errorCode !== null) {
    return { stateLabel, detail: ERROR_LABELS[job.errorCode], reportHref: null, canResume: false };
  }
  return {
    stateLabel,
    detail: canResume ? "Se detuvo el seguimiento automático." : null,
    reportHref: null,
    canResume,
  };
}
