import type { PublicAuditV2Job, PublicAuditV2JobState } from "./public-audit-v2-admission-api.js";

export type PublicAuditV2Tracking = "active" | "finished" | "stopped" | "error";

export type TrackedPublicAuditV2Job = {
  hostname: string;
  jobId: string;
  state: PublicAuditV2JobState;
  job: PublicAuditV2Job | null;
  tracking: PublicAuditV2Tracking;
  polls: number;
};

export function startTracking(target: { jobId: string; hostname: string }): TrackedPublicAuditV2Job {
  return { hostname: target.hostname, jobId: target.jobId, state: "queued", job: null, tracking: "active", polls: 0 };
}

export function applySnapshot(current: TrackedPublicAuditV2Job, job: PublicAuditV2Job, maxPolls: number): TrackedPublicAuditV2Job {
  const finished = job.state === "complete" || job.state === "incomplete" || job.state === "failed";
  const polls = current.polls + 1;
  return { ...current, job, state: job.state, polls, tracking: finished ? "finished" : polls >= maxPolls ? "stopped" : "active" };
}

export function applyFailure(current: TrackedPublicAuditV2Job, permanent: boolean, maxPolls: number): TrackedPublicAuditV2Job {
  const polls = current.polls + 1;
  return { ...current, polls, tracking: permanent ? "error" : polls >= maxPolls ? "stopped" : "active" };
}

export function resumeTracking(current: TrackedPublicAuditV2Job): TrackedPublicAuditV2Job {
  return current.tracking === "stopped" ? { ...current, tracking: "active", polls: 0 } : current;
}
