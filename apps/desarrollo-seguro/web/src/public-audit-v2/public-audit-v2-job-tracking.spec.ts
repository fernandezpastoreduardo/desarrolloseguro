import { describe, expect, it } from "vitest";
import type { PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { applyFailure, applySnapshot, resumeTracking, startTracking } from "./public-audit-v2-job-tracking.js";

const job = (state: PublicAuditV2Job["state"]): PublicAuditV2Job => ({
  jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org", state, queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null,
});
const start = () => startTracking({ jobId: "11111111-1111-4111-8111-111111111111", hostname: "example.org" });

describe("job tracking transitions", () => {
  it("starts queued and active with no polls", () => {
    expect(start()).toMatchObject({ state: "queued", job: null, tracking: "active", polls: 0 });
  });

  it("finishes on a terminal state and stops at the poll budget otherwise", () => {
    expect(applySnapshot(start(), job("failed"), 5)).toMatchObject({ tracking: "finished", polls: 1, state: "failed" });
    expect(applySnapshot(start(), job("running"), 5).tracking).toBe("active");
    expect(applySnapshot(start(), job("running"), 1).tracking).toBe("stopped");
  });

  it("classifies failures as permanent, transient or exhausted", () => {
    expect(applyFailure(start(), true, 5).tracking).toBe("error");
    expect(applyFailure(start(), false, 5)).toMatchObject({ tracking: "active", polls: 1 });
    expect(applyFailure(start(), false, 1).tracking).toBe("stopped");
  });

  it("resumes only a stopped tracking", () => {
    const stopped = applySnapshot(start(), job("running"), 1);
    expect(resumeTracking(stopped)).toMatchObject({ tracking: "active", polls: 0 });
    const finished = applySnapshot(start(), job("complete"), 5);
    expect(resumeTracking(finished)).toBe(finished);
  });
});
