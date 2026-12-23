import { describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { applyFailure, applySnapshot, resumeTracking, startTracking } from "./public-audit-v2-job-tracking.js";

const job = (state: PublicAuditV2Job["state"], progress: PublicAuditV2Job["progress"] = null): PublicAuditV2Job => ({
  jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org", state, queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress, errorCode: null, reportId: null,
});
const start = () => startTracking({ jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org" });
const limits = { initialMs: 5000 };

describe("job tracking transitions", () => {
  it("starts queued and active with no polls", () => {
    expect(start()).toMatchObject({ state: "queued", job: null, tracking: "active", polls: 0, unchanged: 0, waitedMs: 0 });
  });

  it("counts unchanged answers and restarts the count on any change", () => {
    const first = applySnapshot(start(), job("running", { stage: "capture", code: "started" }), limits);
    expect(first).toMatchObject({ unchanged: 0, waitedMs: 5000 });
    const same = applySnapshot(first, job("running", { stage: "capture", code: "started" }), limits);
    expect(same).toMatchObject({ unchanged: 1, waitedMs: 10_000 });
    expect(applySnapshot(same, job("running", { stage: "capture", code: "completed" }), limits).unchanged).toBe(0);
    expect(applySnapshot(same, job("running", { stage: "consent", code: "started" }), limits).unchanged).toBe(0);
    expect(applySnapshot(same, job("queued"), limits).unchanged).toBe(0);
  });

  it("finishes on a terminal state and stops at the poll limit otherwise", () => {
    expect(applySnapshot(start(), job("failed"), { initialMs: 5000, maxPolls: 1 })).toMatchObject({ tracking: "finished", polls: 1, state: "failed" });
    expect(applySnapshot(start(), job("running"), limits).tracking).toBe("active");
    expect(applySnapshot(start(), job("running"), { initialMs: 5000, maxPolls: 1 }).tracking).toBe("stopped");
  });

  it("stops when the next wait would exceed ten minutes", () => {
    let tracked = start();
    while (tracked.tracking === "active") tracked = applySnapshot(tracked, job("queued"), limits);
    expect(tracked.tracking).toBe("stopped");
    expect(tracked.polls).toBe(33);
    expect(tracked.waitedMs).toBeLessThanOrEqual(600_000);
  });

  it("classifies failures as permanent, transient or exhausted", () => {
    expect(applyFailure(start(), true, limits).tracking).toBe("error");
    expect(applyFailure(start(), false, limits)).toMatchObject({ tracking: "active", polls: 1, unchanged: 1 });
    expect(applyFailure(start(), false, { initialMs: 5000, maxPolls: 1 }).tracking).toBe("stopped");
  });

  it("resumes only a stopped tracking, with a fresh delay and budget", () => {
    const stopped = applySnapshot(start(), job("running"), { initialMs: 5000, maxPolls: 1 });
    const resumed = resumeTracking(stopped);
    expect(resumed).toMatchObject({ tracking: "active", polls: 0, unchanged: 0, waitedMs: 0, signature: null });
    expect(resumed.job).toBe(stopped.job);
    const finished = applySnapshot(start(), job("complete"), limits);
    expect(resumeTracking(finished)).toBe(finished);
  });
});
