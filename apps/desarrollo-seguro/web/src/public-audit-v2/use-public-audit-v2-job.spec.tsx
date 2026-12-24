import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader } from "./use-public-audit-v2-job.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const target = { jobId: JOB, hostname: "example.org" };
const snapshot = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
function setup(loadJob: PublicAuditV2JobLoader["loadJob"], options = { intervalMs: 1000, maxPolls: 3 }) {
  const api: PublicAuditV2JobLoader = { loadJob };
  return renderHook(() => usePublicAuditV2Job(api, target, options));
}

describe("usePublicAuditV2Job", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("polls on mount, follows queued -> running -> complete and then stops", async () => {
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>()
      .mockResolvedValueOnce(snapshot())
      .mockResolvedValueOnce(snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } }))
      .mockResolvedValue(snapshot({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 10 });

    await tick(0);
    expect(loadJob).toHaveBeenCalledWith("example.org", JOB);
    expect(result.current.tracked).toMatchObject({ state: "queued", tracking: "active", polls: 1 });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ state: "running", tracking: "active" });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ state: "complete", tracking: "finished" });
    await tick(5000);
    expect(loadJob).toHaveBeenCalledTimes(3);
  });

  it("stops after the poll budget and resumes on request", async () => {
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>().mockResolvedValue(snapshot());
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 2 });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ tracking: "stopped", polls: 2 });
    await tick(3000);
    expect(loadJob).toHaveBeenCalledTimes(2);

    await act(async () => result.current.resume());
    expect(loadJob).toHaveBeenCalledTimes(3);
    expect(result.current.tracked).toMatchObject({ tracking: "active", polls: 1 });
  });

  it("keeps polling through a transient error but stops on a permanent one", async () => {
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("http_error", 500))
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("invalid_response"));
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 10 });
    await tick(0);
    expect(result.current.tracked).toMatchObject({ tracking: "active", polls: 1 });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ tracking: "error" });
  });

  it("does not start a second request while the previous poll is pending", async () => {
    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    setup(loadJob, { intervalMs: 1000, maxPolls: 10 });
    await tick(3000);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await act(async () => { release(snapshot()); });
  });
});
