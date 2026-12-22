import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FINAL_STATE_HOLD_MS, useReportOpening } from "./report-opening.js";

type Props = Parameters<typeof useReportOpening>[0];
const base = (patch: Partial<Props>): Props => ({ jobId: "job-1", state: "running", reportId: null, onOpen: undefined, ...patch });

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("useReportOpening", () => {
  it("opens at once when the job was already finished on load", () => {
    const onOpen = vi.fn();
    renderHook(() => useReportOpening(base({ state: "incomplete", reportId: "r1", onOpen })));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("r1");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits the hold after a live transition and opens exactly then", () => {
    const onOpen = vi.fn();
    const { rerender } = renderHook((props: Props) => useReportOpening(props), { initialProps: base({ onOpen }) });
    rerender(base({ state: "complete", reportId: "r1", onOpen }));
    act(() => { vi.advanceTimersByTime(FINAL_STATE_HOLD_MS - 1); });
    expect(onOpen).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("r1");
  });

  it("openNow opens immediately and cancels the timer", () => {
    const onOpen = vi.fn();
    const { rerender, result } = renderHook((props: Props) => useReportOpening(props), { initialProps: base({ onOpen }) });
    rerender(base({ state: "complete", reportId: "r1", onOpen }));
    act(() => { result.current(); });
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("r1");
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(FINAL_STATE_HOLD_MS * 2); });
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("clears the timer on unmount and when the job changes", () => {
    const onOpen = vi.fn();
    const { rerender, unmount } = renderHook((props: Props) => useReportOpening(props), { initialProps: base({ onOpen }) });
    rerender(base({ state: "complete", reportId: "r1", onOpen }));
    rerender(base({ jobId: "job-2", state: "running", onOpen }));
    expect(vi.getTimerCount()).toBe(0);
    rerender(base({ jobId: "job-2", state: "complete", reportId: "r2", onOpen }));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    act(() => { vi.advanceTimersByTime(FINAL_STATE_HOLD_MS * 2); });
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("does not open a finished job without report", () => {
    const onOpen = vi.fn();
    renderHook(() => useReportOpening(base({ state: "complete", reportId: null, onOpen })));
    expect(onOpen).not.toHaveBeenCalled();
  });
});
