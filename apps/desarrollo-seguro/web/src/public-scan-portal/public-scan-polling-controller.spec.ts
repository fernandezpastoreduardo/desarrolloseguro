import { afterEach, describe, expect, it, vi } from "vitest";
import { startPublicScanPolling } from "./public-scan-polling-controller.js";

const STATUS = {
  hostname: "example.com",
  enrollment: "on_demand",
  state: "updating",
  failureCode: null,
  activeJobId: "123e4567-e89b-42d3-a456-426614174123",
  lastReport: null,
  checkedAt: "2026-11-03T08:00:00.000Z",
} as const;

describe("public scan polling controller", () => {
  afterEach(() => vi.useRealTimers());

  it("waits before polling, repeats at the interval, then reports the configured limit", async () => {
    vi.useFakeTimers();
    const readStatus = vi.fn().mockResolvedValue(STATUS);
    const onStatus = vi.fn().mockReturnValue(true);
    const onLimit = vi.fn();
    const onError = vi.fn();
    const stop = startPublicScanPolling({
      readStatus,
      onStatus,
      onLimit,
      onError,
      intervalMs: 10,
      maxPolls: 2,
    });

    expect(readStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(readStatus).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith(STATUS);
    await vi.advanceTimersByTimeAsync(10);
    expect(readStatus).toHaveBeenCalledTimes(2);
    expect(onLimit).toHaveBeenCalledOnce();
    expect(onError).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(readStatus).toHaveBeenCalledTimes(2);
    stop();
  });

  it("stops when the status consumer reports a terminal state", async () => {
    vi.useFakeTimers();
    const readStatus = vi.fn().mockResolvedValue(STATUS);
    const onStatus = vi.fn().mockReturnValue(false);
    const onLimit = vi.fn();
    const stop = startPublicScanPolling({
      readStatus,
      onStatus,
      onLimit,
      onError: vi.fn(),
      intervalMs: 10,
      maxPolls: 3,
    });

    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(100);
    expect(readStatus).toHaveBeenCalledOnce();
    expect(onLimit).not.toHaveBeenCalled();
    stop();
  });

  it("continues a previously accumulated per-job poll count", async () => {
    vi.useFakeTimers();
    const readStatus = vi.fn().mockResolvedValue(STATUS);
    const onPollCount = vi.fn();
    const onLimit = vi.fn();
    const stop = startPublicScanPolling({
      readStatus,
      onStatus: vi.fn().mockReturnValue(true),
      onLimit,
      onError: vi.fn(),
      intervalMs: 10,
      maxPolls: 2,
      initialPollCount: 1,
      onPollCount,
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(onPollCount).toHaveBeenCalledWith(2);
    expect(onLimit).toHaveBeenCalledOnce();
    stop();
  });

  it("reports a read error once and stops the cycle", async () => {
    vi.useFakeTimers();
    const readStatus = vi.fn().mockRejectedValue(new Error("transport"));
    const onError = vi.fn();
    const stop = startPublicScanPolling({
      readStatus,
      onStatus: vi.fn().mockReturnValue(true),
      onLimit: vi.fn(),
      onError,
      intervalMs: 10,
      maxPolls: 3,
    });

    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(100);
    expect(readStatus).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
    stop();
  });

  it("clears a scheduled poll when cancelled", () => {
    vi.useFakeTimers();
    const readStatus = vi.fn().mockResolvedValue(STATUS);
    const stop = startPublicScanPolling({
      readStatus,
      onStatus: vi.fn().mockReturnValue(true),
      onLimit: vi.fn(),
      onError: vi.fn(),
      intervalMs: 10,
      maxPolls: 3,
    });
    stop();
    vi.advanceTimersByTime(100);
    expect(readStatus).not.toHaveBeenCalled();
  });

  it("does not report an aborted in-flight read as an error", async () => {
    vi.useFakeTimers();
    let rejectRead: (reason?: unknown) => void = () => undefined;
    let readSignal: AbortSignal | undefined;
    const readStatus = vi.fn().mockImplementation(
      (signal: AbortSignal) => new Promise((_resolve, reject) => {
        readSignal = signal;
        rejectRead = reject;
      }),
    );
    const onError = vi.fn();
    const stop = startPublicScanPolling({
      readStatus,
      onStatus: vi.fn().mockReturnValue(true),
      onLimit: vi.fn(),
      onError,
      intervalMs: 10,
      maxPolls: 3,
    });

    await vi.advanceTimersByTimeAsync(10);
    stop();
    expect(readSignal?.aborted).toBe(true);
    rejectRead(new Error("aborted"));
    await vi.runAllTimersAsync();
    expect(onError).not.toHaveBeenCalled();
  });
});
