import { describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { applyFailure, applySnapshot, delayForState, nextDelayMs, resumeTracking, startTracking } from "./public-audit-v2-job-tracking.js";

const job = (state: PublicAuditV2Job["state"]): PublicAuditV2Job => ({
  jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org", state, queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null,
});
const start = () => startTracking({ jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org" });

describe("job tracking transitions", () => {
  it("starts queued and active with no polls", () => {
    expect(start()).toMatchObject({ state: "queued", job: null, tracking: "active", polls: 0, unchangedPolls: 0 });
  });

  it("finishes on a terminal state and stops once the budget has expired otherwise", () => {
    expect(applySnapshot(start(), job("failed"), true)).toMatchObject({ tracking: "finished", polls: 1, state: "failed" });
    expect(applySnapshot(start(), job("running"), false).tracking).toBe("active");
    expect(applySnapshot(start(), job("running"), true).tracking).toBe("stopped");
  });

  it("classifies failures as permanent, transient or exhausted", () => {
    expect(applyFailure(start(), true, false).tracking).toBe("error");
    expect(applyFailure(start(), false, false)).toMatchObject({ tracking: "active", polls: 1, unchangedPolls: 1 });
    expect(applyFailure(start(), false, true).tracking).toBe("stopped");
  });

  it("resumes only a stopped tracking", () => {
    const stopped = applySnapshot(start(), job("running"), true);
    expect(resumeTracking(stopped)).toMatchObject({ tracking: "active", polls: 0, unchangedPolls: 0 });
    const finished = applySnapshot(start(), job("complete"), false);
    expect(resumeTracking(finished)).toBe(finished);
  });

  it("grows the wait with the polls that saw no stage change", () => {
    expect([1, 2, 3, 4, 40].map((polls) => nextDelayMs(polls, 5_000))).toEqual([5_000, 10_000, 20_000, 30_000, 30_000]);
  });

  it("restarts the count only when the state or the stage changes", () => {
    const at = (stage: "capture" | "consent", code: "started" | "completed") => ({ ...job("running"), progress: { stage, code } });
    const queued = applySnapshot(applySnapshot(start(), job("queued"), false), job("queued"), false);
    expect(queued.unchangedPolls).toBe(2);
    const capture = applySnapshot(queued, at("capture", "started"), false);
    expect(capture.unchangedPolls).toBe(1);
    const sameStage = applySnapshot(capture, at("capture", "completed"), false);
    expect(sameStage.unchangedPolls).toBe(2);
    expect(applySnapshot(sameStage, at("consent", "started"), false).unchangedPolls).toBe(1);
  });

  it("en cola la espera es siempre la base; fuera de cola, la creciente", () => {
    expect([1, 2, 3, 4, 40].map((polls) => delayForState("queued", polls, 5_000))).toEqual([5_000, 5_000, 5_000, 5_000, 5_000]);
    expect([1, 2, 3, 4, 40].map((polls) => delayForState("running", polls, 5_000))).toEqual([5_000, 10_000, 20_000, 30_000, 30_000]);
  });
});
