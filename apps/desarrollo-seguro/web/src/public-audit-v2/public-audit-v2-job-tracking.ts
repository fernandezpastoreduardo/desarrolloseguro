import type { PublicAuditV2Job, PublicAuditV2JobState } from "./public-audit-v2-admission-api.js";

export type PublicAuditV2Tracking = "active" | "finished" | "stopped" | "error";

export type TrackedPublicAuditV2Job = {
  hostname: string;
  jobId: string;
  state: PublicAuditV2JobState;
  job: PublicAuditV2Job | null;
  tracking: PublicAuditV2Tracking;
  polls: number;
  /** Consultas seguidas sin cambio de etapa, contando la que lo mostró; alarga la espera siguiente. */
  unchangedPolls: number;
  /** Consultas fallidas seguidas (red caída o error 5xx); vuelve a 0 con la primera respuesta válida. */
  failedPolls: number;
};

const MAX_BACKOFF_FACTOR = 6;

export function startTracking(target: { jobId: string; hostname: string }): TrackedPublicAuditV2Job {
  return { hostname: target.hostname, jobId: target.jobId, state: "queued", job: null, tracking: "active", polls: 0, unchangedPolls: 0, failedPolls: 0 };
}

/** Espera antes de la siguiente consulta: 1, 2, 4 y desde ahí 6 veces la base (5, 10, 20 y 30 s). */
export function nextDelayMs(unchangedPolls: number, baseMs: number): number {
  return baseMs * Math.min(2 ** (unchangedPolls - 1), MAX_BACKOFF_FACTOR);
}

/**
 * Espera antes de la siguiente consulta. En cola es siempre la base (5 s): el número cambia cuando acaba otro análisis,
 * no por etapas, y una espera creciente haría que la cola avanzara sin que se viera. Fuera de cola, la creciente.
 */
export function delayForState(state: PublicAuditV2JobState, unchangedPolls: number, baseMs: number): number {
  return state === "queued" ? baseMs : nextDelayMs(unchangedPolls, baseMs);
}

function stageOf(job: PublicAuditV2Job): string {
  return `${job.state}:${job.progress === null ? "" : job.progress.stage}`;
}

export function applySnapshot(current: TrackedPublicAuditV2Job, job: PublicAuditV2Job, expired: boolean): TrackedPublicAuditV2Job {
  const finished = job.state === "complete" || job.state === "incomplete" || job.state === "failed";
  const changed = current.job !== null && stageOf(current.job) !== stageOf(job);
  const unchangedPolls = changed ? 1 : current.unchangedPolls + 1;
  return { ...current, job, state: job.state, polls: current.polls + 1, unchangedPolls, failedPolls: 0, tracking: finished ? "finished" : expired ? "stopped" : "active" };
}

export function applyFailure(current: TrackedPublicAuditV2Job, permanent: boolean, expired: boolean): TrackedPublicAuditV2Job {
  const tracking = permanent ? "error" : expired ? "stopped" : "active";
  return { ...current, polls: current.polls + 1, unchangedPolls: current.unchangedPolls + 1, failedPolls: current.failedPolls + 1, tracking };
}

export function resumeTracking(current: TrackedPublicAuditV2Job): TrackedPublicAuditV2Job {
  return current.tracking === "stopped" ? { ...current, tracking: "active", polls: 0, unchangedPolls: 0, failedPolls: 0 } : current;
}
