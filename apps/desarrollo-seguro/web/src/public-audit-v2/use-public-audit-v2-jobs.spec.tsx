import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicAuditV2AdmissionApiError, type PublicAuditV2Job } from "./public-audit-v2-admission-api.js";
import { describeAdmissionError, usePublicAuditV2Jobs, type PublicAuditV2JobsApi } from "./use-public-audit-v2-jobs.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const REPORT = "22222222-2222-4222-8222-222222222222";
const snapshot = (patch: Partial<PublicAuditV2Job> = {}): PublicAuditV2Job => ({
  jobId: JOB, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z",
  startedAt: null, finishedAt: null, progress: null, errorCode: null, reportId: null, ...patch,
});

function setup(loadJob: PublicAuditV2JobsApi["loadJob"], options = { intervalMs: 1000, maxPolls: 3 }) {
  const requestAnalysis = vi.fn<PublicAuditV2JobsApi["requestAnalysis"]>().mockResolvedValue({ hostname: "example.org", jobId: JOB, state: "queued" });
  const api: PublicAuditV2JobsApi = { requestAnalysis, loadJob };
  return { requestAnalysis, ...renderHook(() => usePublicAuditV2Jobs(api, options)) };
}
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("usePublicAuditV2Jobs", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("adds an admitted job and follows it queued -> running -> complete, then stops polling", async () => {
    const loadJob = vi.fn<PublicAuditV2JobsApi["loadJob"]>()
      .mockResolvedValueOnce(snapshot())
      .mockResolvedValueOnce(snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } }))
      .mockResolvedValue(snapshot({ state: "complete", finishedAt: "2026-12-15T10:01:00.000Z", reportId: REPORT }));
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 10 });

    await act(async () => { await expect(result.current.submit("example.org")).resolves.toEqual({ ok: true }); });
    expect(result.current.jobs).toHaveLength(1);
    expect(result.current.jobs[0]).toMatchObject({ state: "queued", job: null, tracking: "active" });

    await tick(1000);
    expect(result.current.jobs[0]).toMatchObject({ state: "queued", tracking: "active", polls: 1 });
    await tick(1000);
    expect(result.current.jobs[0]).toMatchObject({ state: "running", tracking: "active" });
    await tick(1000);
    expect(result.current.jobs[0]).toMatchObject({ state: "complete", tracking: "finished" });

    await tick(5000);
    expect(loadJob).toHaveBeenCalledTimes(3);
  });

  it("does not duplicate a job that is already tracked", async () => {
    const { result } = setup(vi.fn());
    await act(async () => { await result.current.submit("example.org"); await result.current.submit("example.org"); });
    expect(result.current.jobs).toHaveLength(1);
  });

  it("reports an admission failure with a safe message and tracks nothing", async () => {
    const loadJob = vi.fn();
    const { result, requestAnalysis } = setup(loadJob);
    requestAnalysis.mockRejectedValue(new PublicAuditV2AdmissionApiError("capacity", 503));
    let outcome: unknown;
    await act(async () => { outcome = await result.current.submit("example.org"); });
    expect(outcome).toEqual({ ok: false, message: "Hay demasiados análisis en cola. Inténtalo de nuevo en unos minutos." });
    expect(result.current.jobs).toEqual([]);
  });

  it("stops after the poll budget and resumes on request", async () => {
    const loadJob = vi.fn<PublicAuditV2JobsApi["loadJob"]>().mockResolvedValue(snapshot());
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 2 });
    await act(async () => { await result.current.submit("example.org"); });
    await tick(2000);
    expect(result.current.jobs[0]).toMatchObject({ tracking: "stopped", polls: 2 });
    await tick(3000);
    expect(loadJob).toHaveBeenCalledTimes(2);

    act(() => result.current.resume(JOB));
    expect(result.current.jobs[0]).toMatchObject({ tracking: "active", polls: 0 });
    await tick(1000);
    expect(loadJob).toHaveBeenCalledTimes(3);
  });

  it("keeps polling through a transient error but stops on a permanent one", async () => {
    const loadJob = vi.fn<PublicAuditV2JobsApi["loadJob"]>()
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("http_error", 500))
      .mockRejectedValueOnce(new PublicAuditV2AdmissionApiError("invalid_response"));
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 10 });
    await act(async () => { await result.current.submit("example.org"); });
    await tick(1000);
    expect(result.current.jobs[0]).toMatchObject({ tracking: "active", polls: 1 });
    await tick(1000);
    expect(result.current.jobs[0]).toMatchObject({ tracking: "error" });
  });

  it("does not start a second request for a job whose previous poll is still pending", async () => {
    let release: (job: PublicAuditV2Job) => void = () => undefined;
    const loadJob = vi.fn<PublicAuditV2JobsApi["loadJob"]>().mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const { result } = setup(loadJob, { intervalMs: 1000, maxPolls: 10 });
    await act(async () => { await result.current.submit("example.org"); });
    await tick(3000);
    expect(loadJob).toHaveBeenCalledTimes(1);
    await act(async () => { release(snapshot()); });
  });
});

describe("describeAdmissionError", () => {
  it("never echoes unknown error content", () => {
    expect(describeAdmissionError(new Error("secret stack"))).toBe("No se pudo solicitar el análisis. Inténtalo de nuevo.");
    expect(describeAdmissionError(new PublicAuditV2AdmissionApiError("unavailable", 404))).toBe("El análisis V2 todavía no está disponible.");
  });
});
