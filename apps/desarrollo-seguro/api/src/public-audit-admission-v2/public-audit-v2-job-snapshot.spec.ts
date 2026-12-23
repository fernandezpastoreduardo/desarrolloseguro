import { describe, expect, it } from "vitest";
import { parsePublicAuditV2JobSnapshot } from "./public-audit-v2-job-snapshot.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const base = {
  jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "queued",
  queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null,
  progress: null, errorCode: null, reportId: null,
};
const parse = (patch: Record<string, unknown>) => parsePublicAuditV2JobSnapshot({ ...base, ...patch }, "example.org", JOB);

describe("parsePublicAuditV2JobSnapshot", () => {
  it("accepts every consistent state", () => {
    expect(parse({}).state).toBe("queued");
    expect(parse({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } }).progress)
      .toEqual({ stage: "capture", code: "started" });
    expect(parse({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }).reportId).toBe(REPORT);
    expect(parse({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" }).errorCode)
      .toBe("capture_failed");
  });

  it("keeps the last phase of a failed job, or none", () => {
    const failed = { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "consent_incomplete" };
    expect(parse({ ...failed, progress: { stage: "consent", code: "started" } }).progress)
      .toEqual({ stage: "consent", code: "started" });
    expect(parse(failed).progress).toBeNull();
  });

  it.each([
    ["unknown state", { state: "paused" }],
    ["failed with unknown stage", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", progress: { stage: "x", code: "started" } }],
    ["complete with progress", { state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT, progress: { stage: "assembly", code: "completed" } }],
    ["incomplete with progress", { state: "incomplete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT, progress: { stage: "assembly", code: "partial" } }],
    ["extra field", { cookie: "x" }],
    ["other hostname", { hostname: "other.org" }],
    ["other job", { jobId: REPORT }],
    ["profile", { profileVersion: "domain-v5" }],
    ["queued with progress", { progress: { stage: "capture", code: "started" } }],
    ["running without progress", { state: "running", startedAt: "2026-12-15T10:00:05.000Z" }],
    ["running with unknown stage", { state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "x", code: "started" } }],
    ["complete without report", { state: "complete", finishedAt: "2026-12-15T10:01:00.000Z" }],
    ["queued with report", { reportId: REPORT }],
    ["failed without code", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z" }],
    ["failed with unlisted code", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "stack trace" }],
    ["terminal without finishedAt", { state: "failed", errorCode: "capture_failed" }],
    ["finished before queued", { state: "failed", errorCode: "capture_failed", finishedAt: "2026-12-15T09:00:00.000Z" }],
    ["bad timestamp", { queuedAt: "yesterday" }],
  ])("rejects %s", (_name, patch) => {
    expect(() => parse(patch)).toThrow("public_audit_v2_job_snapshot_invalid");
  });

  it("rejects non-objects", () => {
    expect(() => parsePublicAuditV2JobSnapshot(null, "example.org", JOB)).toThrow("public_audit_v2_job_snapshot_invalid");
  });
});
