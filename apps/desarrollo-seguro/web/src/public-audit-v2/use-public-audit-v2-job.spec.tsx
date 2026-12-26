import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { usePublicAuditV2Job, type PublicAuditV2JobLoader, type PublicAuditV2JobOptions } from "./use-public-audit-v2-job.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const target = { jobId: JOB, hostname: "example.org" };
const snapshot = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, failureCategory: null, failureStage: null, reportId: null, ...patch,
});
/** Avanza en pasos de 1 s: React solo programa la siguiente consulta al cerrar cada `act`. */
const tick = async (ms: number) => {
  let left = ms;
  do {
    const step = Math.min(left, 1_000);
    await act(async () => { await vi.advanceTimersByTimeAsync(step); });
    left -= step;
  } while (left > 0);
};
function setup(loadJob: PublicAuditV2JobLoader["loadJob"], options: PublicAuditV2JobOptions = { intervalMs: 1000, budgetMs: 60_000 }) {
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
    const { result } = setup(loadJob, { intervalMs: 1000, budgetMs: 60_000 });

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

  /** Instantes (ms desde el montaje) en los que se consultó, con las opciones reales salvo que se indiquen. */
  const running = () => snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } });
  function recorder(answer: () => PublicAuditV2Job = running) {
    const origin = Date.now();
    const times: number[] = [];
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>().mockImplementation(async () => {
      times.push(Date.now() - origin);
      return answer();
    });
    return { loadJob, times };
  }
  const unchangedSchedule = [0, 5_000, 15_000, ...Array.from({ length: 19 }, (_, i) => 35_000 + i * 30_000), 600_000];

  it("backs off 5, 10, 20 and then 30 s, and spends the same ten minutes in total", async () => {
    const { loadJob, times } = recorder();
    const { result } = setup(loadJob, {});
    await tick(0);
    await tick(599_999);
    expect(result.current.tracked.tracking).toBe("active");
    await tick(1);
    expect(times).toEqual(unchangedSchedule);
    expect(result.current.tracked.tracking).toBe("stopped");
    expect(vi.getTimerCount()).toBe(0);
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(23);
  });

  it("goes back to 5 s when the stage changes, but not when only the code does", async () => {
    let current = snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z" });
    const { loadJob, times } = recorder(() => current);
    setup(loadJob, {});
    await tick(0);
    await tick(15_000);
    current = snapshot({ state: "running", progress: { stage: "capture", code: "started" } });
    await tick(35_000 - 15_000 + 15_000);
    expect(times).toEqual([0, 5_000, 15_000, 35_000, 40_000, 50_000]);
    current = snapshot({ state: "running", progress: { stage: "capture", code: "completed" } });
    await tick(40_000);
    expect(times.slice(6)).toEqual([70_000]);
  });

  it("keeps backing off through transient errors", async () => {
    const origin = Date.now();
    const times: number[] = [];
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>().mockImplementation(async () => {
      times.push(Date.now() - origin);
      throw new PublicAuditV2AdmissionApiError("http_error", 500);
    });
    setup(loadJob, {});
    await tick(0);
    await tick(65_000);
    expect(times).toEqual([0, 5_000, 15_000, 35_000, 65_000]);
  });

  it("resumes on request with an immediate query and a fresh budget", async () => {
    const { loadJob, times } = recorder();
    const { result } = setup(loadJob, {});
    await tick(700_000);
    expect(result.current.tracked.tracking).toBe("stopped");

    await act(async () => result.current.resume());
    expect(result.current.tracked).toMatchObject({ tracking: "active", polls: 1 });
    await tick(600_000);
    expect(times.slice(23)).toEqual(unchangedSchedule.map((ms) => ms + 700_000));
    expect(result.current.tracked.tracking).toBe("stopped");
  });

  it.each(["complete", "incomplete", "failed"] as const)("leaves no timer once the job is %s", async (state) => {
    const { loadJob } = recorder(() => snapshot({ state }));
    setup(loadJob, {});
    await tick(0);
    expect(vi.getTimerCount()).toBe(0);
    await tick(600_000);
    expect(loadJob).toHaveBeenCalledTimes(1);
  });

  it("leaves no timer after unmounting, even if a query answers later", async () => {
    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>()
      .mockResolvedValueOnce(snapshot())
      .mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const waiting = setup(loadJob, {});
    await tick(0);
    waiting.unmount();
    expect(vi.getTimerCount()).toBe(0);

    const pending = setup(loadJob, {});
    await tick(0);
    pending.unmount();
    await act(async () => { release(snapshot()); });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps polling through a transient error but stops on a permanent one", async () => {
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("http_error", 500))
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("invalid_response"));
    const { result } = setup(loadJob, { intervalMs: 1000, budgetMs: 60_000 });
    await tick(0);
    expect(result.current.tracked).toMatchObject({ tracking: "active", polls: 1 });
    await tick(1000);
    expect(result.current.tracked).toMatchObject({ tracking: "error" });
  });

  it("does not start a second request while the previous poll is pending", async () => {
    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const loadJob = vi.fn<PublicAuditV2JobLoader["loadJob"]>().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    setup(loadJob, { intervalMs: 1000, budgetMs: 60_000 });
    await tick(30_000);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await act(async () => { release(snapshot()); });
    await tick(999);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await tick(1);
    expect(loadJob).toHaveBeenCalledTimes(2);
  });

  describe("en cola", () => {
    it("consulta cada 5 s sin espera creciente y sigue 15 min sin parar", async () => {
      const { loadJob, times } = recorder(() => snapshot({ queueAhead: 3 }));
      const { result } = setup(loadJob, {});
      await tick(0);
      await tick(15 * 60_000);
      expect(result.current.tracked.tracking).toBe("active");
      expect(times.slice(0, 5)).toEqual([0, 5_000, 10_000, 15_000, 20_000]);
      expect(times.length).toBeGreaterThanOrEqual(180);
    });

    it("3 -> 2 -> 1 -> 0 -> en marcha: cada consulta trae el número nuevo y el plazo de 10 min cuenta desde que arranca", async () => {
      const queue = [3, 2, 1, 0];
      let call = 0;
      const { loadJob, times } = recorder(() => {
        const ahead = queue[call++];
        return ahead === undefined
          ? snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } })
          : snapshot({ queueAhead: ahead });
      });
      const { result } = setup(loadJob, {});
      await tick(0);
      for (const ahead of [3, 2, 1, 0]) {
        expect(result.current.tracked.job?.queueAhead).toBe(ahead);
        await tick(5_000);
      }
      expect(result.current.tracked.state).toBe("running");
      await tick(9 * 60_000);
      expect(result.current.tracked.tracking).toBe("active");
      expect(times.slice(0, 5)).toEqual([0, 5_000, 10_000, 15_000, 20_000]);
    });

    it("al volver a la pestaña consulta en el acto", async () => {
      const { loadJob, times } = recorder(() => snapshot({ queueAhead: 2 }));
      setup(loadJob, {});
      await tick(0);
      await tick(2_000);
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
      await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
      expect(times).toEqual([0, 2_000]);
    });
  });
});
