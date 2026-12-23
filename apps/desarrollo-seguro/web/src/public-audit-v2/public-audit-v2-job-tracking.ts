import type { PublicAuditV2Job, PublicAuditV2JobState } from "./public-audit-v2-admission-api.js";
import { fitsWaitBudget, pollDelayMs } from "./public-audit-v2-poll-schedule.js";

export type PublicAuditV2Tracking = "active" | "finished" | "stopped" | "error";

export type TrackedPublicAuditV2Job = {
  hostname: string;
  jobId: string;
  state: PublicAuditV2JobState;
  job: PublicAuditV2Job | null;
  tracking: PublicAuditV2Tracking;
  polls: number;
  /** Respuestas seguidas sin cambios; marca la siguiente espera. */
  unchanged: number;
  /** Espera acumulada del seguimiento automático en curso. */
  waitedMs: number;
  /** Última situación vista (estado y fase); null hasta la primera respuesta o al reanudar. */
  signature: string | null;
};

/** `maxPolls` es un límite opcional que se suma al presupuesto de tiempo. */
export type PollLimits = { initialMs: number; maxPolls?: number };

export function startTracking(target: { jobId: string; hostname: string }): TrackedPublicAuditV2Job {
  return { hostname: target.hostname, jobId: target.jobId, state: "queued", job: null, tracking: "active", polls: 0, unchanged: 0, waitedMs: 0, signature: null };
}

export function applySnapshot(current: TrackedPublicAuditV2Job, job: PublicAuditV2Job, limits: PollLimits): TrackedPublicAuditV2Job {
  const signature = [job.state, job.progress?.stage, job.progress?.code].join("|");
  const changed = signature !== current.signature;
  const next = { ...current, job, state: job.state, signature, unchanged: changed ? 0 : current.unchanged + 1 };
  const finished = job.state === "complete" || job.state === "incomplete" || job.state === "failed";
  return finished ? { ...next, polls: current.polls + 1, tracking: "finished" } : countPoll(next, limits);
}

/** Un error transitorio cuenta como respuesta sin cambios. */
export function applyFailure(current: TrackedPublicAuditV2Job, permanent: boolean, limits: PollLimits): TrackedPublicAuditV2Job {
  if (permanent) return { ...current, polls: current.polls + 1, tracking: "error" };
  return countPoll({ ...current, unchanged: current.unchanged + 1 }, limits);
}

export function resumeTracking(current: TrackedPublicAuditV2Job): TrackedPublicAuditV2Job {
  return current.tracking === "stopped" ? { ...current, tracking: "active", polls: 0, unchanged: 0, waitedMs: 0, signature: null } : current;
}

/** Cuenta la consulta y decide si cabe otra espera. */
function countPoll(next: TrackedPublicAuditV2Job, { initialMs, maxPolls }: PollLimits): TrackedPublicAuditV2Job {
  const polls = next.polls + 1;
  const delayMs = pollDelayMs(next.unchanged, initialMs);
  if ((maxPolls !== undefined && polls >= maxPolls) || !fitsWaitBudget(next.waitedMs, delayMs)) {
    return { ...next, polls, tracking: "stopped" };
  }
  return { ...next, polls, waitedMs: next.waitedMs + delayMs, tracking: "active" };
}
