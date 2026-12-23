import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_V2_STAGES, type PublicAuditV2Job } from "../public-audit-v2-admission-api.js";
import { holdStageFloor } from "./hold-stage-floor.js";

const job = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: "7f8f3c52-5d0e-4e0a-9c1e-1d2f3a4b5c6d", hostname: "example.com", state: "running",
  queuedAt: "2026-12-19T10:00:00.000Z", startedAt: "2026-12-19T10:01:00.000Z", finishedAt: null,
  progress: null, errorCode: null, reportId: null, ...patch,
});
const at = (stage: NonNullable<PublicAuditV2Job["progress"]>["stage"], code: NonNullable<PublicAuditV2Job["progress"]>["code"]) =>
  job({ progress: { stage, code } });

describe("holdStageFloor", () => {
  it("raises the floor on advance and never lowers it on a regression", () => {
    const first = holdStageFloor(null, at("capture", "completed"));
    const back = holdStageFloor(first.floor, at("deterministic_checks", "started"));
    expect(back.job.progress).toEqual({ stage: "capture", code: "completed" });
    expect(back.floor).toBe(first.floor);
    const next = holdStageFloor(back.floor, at("assembly", "completed"));
    expect(next.job.progress).toEqual({ stage: "assembly", code: "completed" });
  });

  it("follows the canonical engine sequence phase by phase without jumps or regressions", () => {
    const sequence = PUBLIC_AUDIT_V2_STAGES.flatMap((stage) => [at(stage, "started"), at(stage, "completed")]);
    let floor = null as ReturnType<typeof holdStageFloor>["floor"];
    const seen = sequence.map((item) => {
      const held = holdStageFloor(floor, item);
      floor = held.floor;
      return held.job.progress?.stage;
    });
    // Cada evento llega tal cual: con el orden canónico el suelo nunca interviene.
    expect(seen).toEqual(sequence.map((item) => item.progress?.stage));
    expect(seen.map((stage) => PUBLIC_AUDIT_V2_STAGES.indexOf(stage!))).toEqual(
      [...seen.map((stage) => PUBLIC_AUDIT_V2_STAGES.indexOf(stage!))].sort((a, b) => a - b),
    );
  });

  it("lets the code change inside the same stage", () => {
    const first = holdStageFloor(null, at("consent", "started"));
    expect(holdStageFloor(first.floor, at("consent", "partial")).job.progress).toEqual({ stage: "consent", code: "partial" });
  });

  it("keeps the seen stage if a running job momentarily has no progress", () => {
    const first = holdStageFloor(null, at("capture", "started"));
    expect(holdStageFloor(first.floor, job()).job.progress).toEqual({ stage: "capture", code: "started" });
  });

  it("never lowers the stage of a failed job below what this session saw", () => {
    const first = holdStageFloor(null, at("consent", "started"));
    const failed = job({ state: "failed", errorCode: "lease_expired", progress: { stage: "capture", code: "started" } });
    expect(holdStageFloor(first.floor, failed).job.progress).toEqual({ stage: "consent", code: "started" });
  });

  it("gives a failed job without progress (older API) the stage seen in this session, and nothing if none", () => {
    const first = holdStageFloor(null, at("consent", "started"));
    const failed = job({ state: "failed", errorCode: "lease_expired" });
    expect(holdStageFloor(first.floor, failed).job).toMatchObject({ state: "failed", progress: { stage: "consent", code: "started" } });
    expect(holdStageFloor(null, failed).job.progress).toBeNull();
  });

  it("passes finished jobs through and resets for another job id", () => {
    const first = holdStageFloor(null, at("assembly", "completed"));
    const done = job({ state: "complete", finishedAt: "2026-12-19T10:03:00.000Z", reportId: "r" });
    expect(holdStageFloor(first.floor, done).job).toBe(done);
    const other = at("navigation", "started");
    other.jobId = "00000000-0000-4000-8000-000000000000";
    expect(holdStageFloor(first.floor, other).job.progress).toEqual({ stage: "navigation", code: "started" });
  });
});
