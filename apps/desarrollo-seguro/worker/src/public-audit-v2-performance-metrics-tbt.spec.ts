import { describe, expect, it } from "vitest";
import { computeTotalBlockingTimeMs } from "./public-audit-v2-performance-metrics-tbt.js";

const WINDOW_END = 10_000;
const task = (startTime: number, duration: number) => ({ startTime, duration });

describe("computeTotalBlockingTimeMs", () => {
  it("adds (duration − 50 ms) of each long task between FCP and the window end", () => {
    expect(computeTotalBlockingTimeMs([task(1_000, 120), task(3_000, 80)], 500, WINDOW_END)).toBe(100);
  });

  it("is 0 (measured, not missing) with no long tasks", () => {
    expect(computeTotalBlockingTimeMs([], 500, WINDOW_END)).toBe(0);
  });

  it("returns null without FCP", () => {
    expect(computeTotalBlockingTimeMs([task(1_000, 120)], null, WINDOW_END)).toBeNull();
  });

  it("ignores time before FCP by clipping the task at FCP", () => {
    // Tarea 900-1 100 con FCP en 1 000: solo cuenta 1 000-1 100 (100 ms) → 50 ms bloqueantes.
    expect(computeTotalBlockingTimeMs([task(900, 200)], 1_000, WINDOW_END)).toBe(50);
  });

  it("clips a task that straddles the window end", () => {
    // Tarea 9 900-10 300 con cierre en 10 000: cuenta 100 ms → 50 ms bloqueantes.
    expect(computeTotalBlockingTimeMs([task(9_900, 400)], 500, WINDOW_END)).toBe(50);
  });

  it("does not count tasks that start after the window end", () => {
    expect(computeTotalBlockingTimeMs([task(WINDOW_END + 10, 300)], 500, WINDOW_END)).toBe(0);
  });

  it("contributes nothing for a task of exactly 50 ms or less inside the window", () => {
    expect(computeTotalBlockingTimeMs([task(1_000, 50)], 500, WINDOW_END)).toBe(0);
    expect(computeTotalBlockingTimeMs([task(1_000, 30)], 500, WINDOW_END)).toBe(0);
  });

  it("returns null when FCP is after the window end", () => {
    expect(computeTotalBlockingTimeMs([task(1_000, 120)], WINDOW_END + 1, WINDOW_END)).toBeNull();
  });

  it("fails closed on NaN, negative or non-finite task values", () => {
    expect(computeTotalBlockingTimeMs([task(1_000, Number.NaN)], 500, WINDOW_END)).toBeNull();
    expect(computeTotalBlockingTimeMs([task(-1, 120)], 500, WINDOW_END)).toBeNull();
    expect(computeTotalBlockingTimeMs([task(1_000, -120)], 500, WINDOW_END)).toBeNull();
    expect(computeTotalBlockingTimeMs([task(Number.POSITIVE_INFINITY, 120)], 500, WINDOW_END)).toBeNull();
  });

  it("gives the same result regardless of task order", () => {
    const tasks = [task(1_000, 120), task(3_000, 80), task(2_000, 200)];
    expect(computeTotalBlockingTimeMs([...tasks].reverse(), 500, WINDOW_END))
      .toBe(computeTotalBlockingTimeMs(tasks, 500, WINDOW_END));
  });
});
