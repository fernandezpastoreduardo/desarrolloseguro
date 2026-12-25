import { describe, expect, it } from "vitest";
import { parsePublicAuditV2JobSnapshot } from "./public-audit-v2-job-snapshot.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const base = {
  jobId: JOB, hostname: "example.org", profileVersion: "public-audit-v1", state: "queued",
  queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null, finishedAt: null,
  progress: null, errorCode: null, failureCategory: null, reportId: null,
};
const parse = (patch: Record<string, unknown>) => parsePublicAuditV2JobSnapshot({ ...base, ...patch }, "example.org", JOB);

describe("parsePublicAuditV2JobSnapshot", () => {
  it("accepts every consistent state", () => {
    expect(parse({}).state).toBe("queued");
    expect(parse({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } }).progress)
      .toEqual({ stage: "capture", code: "started" });
    expect(parse({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }).reportId).toBe(REPORT);
    // Informe retirado por la retención (migración 106): el trabajo terminal conserva estado y fechas sin informe.
    expect(parse({ state: "complete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: null }).reportId).toBeNull();
    expect(parse({ state: "incomplete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId: null }).state).toBe("incomplete");
    expect(parse({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" }).errorCode)
      .toBe("capture_failed");
  });

  it("accepts queueAhead only on queued jobs, as a non-negative integer", () => {
    expect(parse({ queueAhead: 0 }).queueAhead).toBe(0);
    expect(parse({ queueAhead: 3 }).queueAhead).toBe(3);
    expect(parse({}).queueAhead).toBeUndefined();
    for (const bad of [-1, 1.5, "1", null]) expect(() => parse({ queueAhead: bad })).toThrow("public_audit_v2_job_snapshot_invalid");
    expect(() => parse({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" }, queueAhead: 1 }))
      .toThrow("public_audit_v2_job_snapshot_invalid");
  });

  it("accepts a failure category only on failed jobs, and null for jobs failed before the category existed", () => {
    const failed = { state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" };
    expect(parse({ ...failed, failureCategory: "timeout_global" }).failureCategory).toBe("timeout_global");
    expect(parse({ ...failed, failureCategory: null }).failureCategory).toBeNull();
    expect(parse({}).failureCategory).toBeNull();
  });

  it.each([
    ["unknown state", { state: "paused" }],
    ["extra field", { cookie: "x" }],
    ["other hostname", { hostname: "other.org" }],
    ["other job", { jobId: REPORT }],
    ["profile", { profileVersion: "domain-v5" }],
    ["queued with progress", { progress: { stage: "capture", code: "started" } }],
    ["running without progress", { state: "running", startedAt: "2026-12-15T10:00:05.000Z" }],
    ["running with unknown stage", { state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "x", code: "started" } }],
    ["queued with report", { reportId: REPORT }],
    ["failed with report", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", reportId: REPORT }],
    ["failed without code", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z" }],
    ["failed with unlisted code", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "stack trace" }],
    ["terminal without finishedAt", { state: "failed", errorCode: "capture_failed" }],
    ["finished before queued", { state: "failed", errorCode: "capture_failed", finishedAt: "2026-12-15T09:00:00.000Z" }],
    ["bad timestamp", { queuedAt: "yesterday" }],
    ["failed with unlisted category", { state: "failed", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", failureCategory: "restricted_access_maybe" }],
    ["category on a complete job", { state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT, failureCategory: "timeout_global" }],
  ])("rejects %s", (_name, patch) => {
    expect(() => parse(patch)).toThrow("public_audit_v2_job_snapshot_invalid");
  });

  it("rejects a snapshot without the failureCategory key", () => {
    const withoutKey: Record<string, unknown> = { ...base };
    delete withoutKey.failureCategory;
    expect(() => parsePublicAuditV2JobSnapshot(withoutKey, "example.org", JOB)).toThrow("public_audit_v2_job_snapshot_invalid");
  });

  it("rejects non-objects", () => {
    expect(() => parsePublicAuditV2JobSnapshot(null, "example.org", JOB)).toThrow("public_audit_v2_job_snapshot_invalid");
  });
});
