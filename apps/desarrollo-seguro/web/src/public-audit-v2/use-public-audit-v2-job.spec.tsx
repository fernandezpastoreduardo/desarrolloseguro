import { StrictMode } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader, type PublicAuditV2JobOptions } from "./use-public-audit-v2-job.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const OTHER_JOB = "33333333-3333-4333-8333-333333333333";
const REPORT = "22222222-2222-4222-8222-222222222222";
const target = { jobId: JOB, hostname: "example.org" };
const snapshot = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, reportId: null, ...patch,
});
const running = () => snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } });
const loader = () => vi.fn<PublicAuditV2JobLoader["loadJob"]>();
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
function setup(loadJob: PublicAuditV2JobLoader["loadJob"], options?: PublicAuditV2JobOptions) {
  const api: PublicAuditV2JobLoader = { loadJob };
  return renderHook(() => usePublicAuditV2Job(api, target, options));
}

describe("usePublicAuditV2Job", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("polls on mount, follows queued -> running -> complete and then stops", async () => {
    const loadJob = loader()
      .mockResolvedValueOnce(snapshot())
      .mockResolvedValueOnce(running())
      .mockResolvedValue(snapshot({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    const { result } = setup(loadJob);

    await tick(0);
    expect(loadJob).toHaveBeenCalledWith("example.org", JOB);
    expect(result.current.tracked).toMatchObject({ state: "queued", tracking: "active", polls: 1 });
    await tick(5000);
    expect(result.current.tracked).toMatchObject({ state: "running", tracking: "active" });
    await tick(5000);
    expect(result.current.tracked).toMatchObject({ state: "complete", tracking: "finished" });
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(3);
  });

  it("asks at most 6 times in the first minute and 35 in ten minutes while nothing changes", async () => {
    const loadJob = loader().mockResolvedValue(running());
    const { result } = setup(loadJob);
    await tick(60_000);
    expect(loadJob.mock.calls.length).toBeLessThanOrEqual(6);
    expect(loadJob).toHaveBeenCalledTimes(6);
    await tick(540_000);
    expect(loadJob.mock.calls.length).toBeLessThanOrEqual(35);
    expect(loadJob).toHaveBeenCalledTimes(33);
    expect(result.current.tracked.tracking).toBe("stopped");
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(33);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["failed", "complete", "incomplete"] as const)("asks nothing more after %s", async (state) => {
    const loadJob = loader().mockResolvedValue(snapshot({ state, finishedAt: "2026-12-15T10:01:00.000Z" }));
    const { result } = setup(loadJob);
    await tick(0);
    await tick(600_000);
    expect(result.current.tracked.tracking).toBe("finished");
    expect(loadJob).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("goes back to 5 s after a change", async () => {
    let job = snapshot();
    const loadJob = loader().mockImplementation(async () => job);
    setup(loadJob);
    await tick(28_750);
    expect(loadJob).toHaveBeenCalledTimes(5);
    job = running();
    await tick(16_875);
    expect(loadJob).toHaveBeenCalledTimes(6);
    await tick(4999);
    expect(loadJob).toHaveBeenCalledTimes(6);
    await tick(1);
    expect(loadJob).toHaveBeenCalledTimes(7);
  });

  it("waits longer after each transient error", async () => {
    const loadJob = loader().mockRejectedValue(new PublicAuditV2AdmissionApiError("http_error", 500));
    const { result } = setup(loadJob);
    await tick(0);
    let calls = 1;
    for (const delay of [5000, 7500, 11_250, 16_875, 20_000, 20_000]) {
      await tick(delay - 1);
      expect(loadJob).toHaveBeenCalledTimes(calls);
      await tick(1);
      expect(loadJob).toHaveBeenCalledTimes(++calls);
    }
    expect(result.current.tracked.tracking).toBe("active");
  });

  it("stops on a permanent error", async () => {
    const loadJob = loader()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("http_error", 500))
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("invalid_response"));
    const { result } = setup(loadJob);
    await tick(5000);
    expect(result.current.tracked.tracking).toBe("error");
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(2);
  });

  it("stops at the optional poll limit and resumes at once with the initial delay", async () => {
    const loadJob = loader().mockResolvedValue(snapshot());
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 2 });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ tracking: "stopped", polls: 2 });
    await tick(30_000);
    expect(loadJob).toHaveBeenCalledTimes(2);

    await act(async () => result.current.resume());
    expect(loadJob).toHaveBeenCalledTimes(3);
    expect(result.current.tracked).toMatchObject({ tracking: "active", polls: 1, unchanged: 0, waitedMs: 1000 });
  });

  it("gets a new ten-minute budget on resume", async () => {
    const loadJob = loader().mockResolvedValue(snapshot());
    const { result } = setup(loadJob);
    await tick(600_000);
    expect(result.current.tracked.tracking).toBe("stopped");
    await act(async () => result.current.resume());
    expect(loadJob).toHaveBeenCalledTimes(34);
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(66);
  });

  it("never has two requests in flight when the answer is slower than the delay", async () => {
    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const loadJob = loader().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    setup(loadJob);
    await tick(60_000);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await act(async () => { release(snapshot()); });
    await tick(4999);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(loadJob).toHaveBeenCalledTimes(2);
  });

  it("asks nothing after unmounting, whether it was waiting or a request was pending", async () => {
    const loadJob = loader().mockResolvedValue(snapshot());
    const waiting = setup(loadJob);
    await tick(0);
    waiting.unmount();
    expect(vi.getTimerCount()).toBe(0);
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledOnce();

    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const slow = loader().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    setup(slow).unmount();
    await act(async () => { release(snapshot()); });
    expect(vi.getTimerCount()).toBe(0);
    await tick(600_000);
    expect(slow).toHaveBeenCalledOnce();
  });

  it("ignores the late answer of the previous job", async () => {
    const releases = new Map<string, (job: PublicAuditV2Job) => void>();
    const loadJob = loader().mockImplementation((_host, jobId) => new Promise((resolve) => { releases.set(jobId, resolve); }));
    const api: PublicAuditV2JobLoader = { loadJob };
    const { result, rerender } = renderHook((jobId: string) => usePublicAuditV2Job(api, { jobId, hostname: "example.org" }), { initialProps: JOB });
    rerender(OTHER_JOB);
    expect(result.current.tracked).toMatchObject({ jobId: OTHER_JOB, job: null });
    await act(async () => { releases.get(JOB)?.(snapshot({ state: "failed" })); });
    expect(result.current.tracked).toMatchObject({ jobId: OTHER_JOB, job: null, tracking: "active" });
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => { releases.get(OTHER_JOB)?.(snapshot({ jobId: OTHER_JOB })); });
    await tick(5000);
    expect(loadJob.mock.calls.map((call) => call[1])).toEqual([JOB, OTHER_JOB, OTHER_JOB]);
  });

  it("keeps a single chain under StrictMode", async () => {
    const loadJob = loader().mockResolvedValue(snapshot());
    const api: PublicAuditV2JobLoader = { loadJob };
    const { result } = renderHook(() => usePublicAuditV2Job(api, target), { wrapper: StrictMode });
    await tick(0);
    expect(loadJob).toHaveBeenCalledOnce();
    expect(result.current.tracked.polls).toBe(1);
    await tick(60_000);
    expect(loadJob).toHaveBeenCalledTimes(6);
  });
});
