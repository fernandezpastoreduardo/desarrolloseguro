import { describe, expect, it } from "vitest";
import { computeCumulativeLayoutShift } from "./public-audit-v2-performance-metrics-cls.js";

const WINDOW_END = 60_000;
const shift = (startTime: number, value: number, hadRecentInput = false) => ({ startTime, value, hadRecentInput });

describe("computeCumulativeLayoutShift", () => {
  it("is 0 (measured, not missing) when there are no layout shifts", () => {
    expect(computeCumulativeLayoutShift([], WINDOW_END)).toBe(0);
  });

  it("sums shifts that fall in one session window (gap ≤ 1 s)", () => {
    expect(computeCumulativeLayoutShift([shift(1_000, 0.1), shift(1_900, 0.05), shift(2_800, 0.02)], WINDOW_END))
      .toBeCloseTo(0.17, 10);
  });

  it("starts a new window when the gap exceeds 1 s and keeps the largest window", () => {
    // Ventana A: 0.1 (1 000 ms). Ventana B: 0.3 + 0.2 (4 000 ms y 4 500 ms). Máximo = 0.5.
    expect(computeCumulativeLayoutShift([shift(1_000, 0.1), shift(4_000, 0.3), shift(4_500, 0.2)], WINDOW_END))
      .toBeCloseTo(0.5, 10);
  });

  it("accepts a gap of exactly 1 000 ms and rejects 1 001 ms", () => {
    expect(computeCumulativeLayoutShift([shift(0, 0.1), shift(1_000, 0.1)], WINDOW_END)).toBeCloseTo(0.2, 10);
    expect(computeCumulativeLayoutShift([shift(0, 0.1), shift(1_001, 0.1)], WINDOW_END)).toBeCloseTo(0.1, 10);
  });

  it("closes a window after 5 s from its first shift, even with small gaps", () => {
    // Gaps de 900 ms: 0, 900, ..., 5 400. El cambio en 5 400 supera 5 000 desde 0 y abre ventana nueva.
    const shifts = [0, 900, 1_800, 2_700, 3_600, 4_500, 5_400].map((time) => shift(time, 0.1));
    expect(computeCumulativeLayoutShift(shifts, WINDOW_END)).toBeCloseTo(0.6, 10);
  });

  it("accepts a window span of exactly 5 000 ms", () => {
    const shifts = [0, 900, 1_800, 2_700, 3_600, 4_500, 5_000].map((time) => shift(time, 0.1));
    expect(computeCumulativeLayoutShift(shifts, WINDOW_END)).toBeCloseTo(0.7, 10);
  });

  it("ignores shifts with hadRecentInput", () => {
    expect(computeCumulativeLayoutShift([shift(100, 0.5, true), shift(200, 0.1)], WINDOW_END)).toBeCloseTo(0.1, 10);
    expect(computeCumulativeLayoutShift([shift(100, 0.5, true)], WINDOW_END)).toBe(0);
  });

  it("ignores shifts after the window end", () => {
    expect(computeCumulativeLayoutShift([shift(100, 0.1), shift(WINDOW_END + 1, 0.4)], WINDOW_END)).toBeCloseTo(0.1, 10);
  });

  it("groups correctly when the entries arrive unordered", () => {
    const ordered = computeCumulativeLayoutShift([shift(1_000, 0.1), shift(4_000, 0.3), shift(4_500, 0.2)], WINDOW_END);
    const shuffled = computeCumulativeLayoutShift([shift(4_500, 0.2), shift(1_000, 0.1), shift(4_000, 0.3)], WINDOW_END);
    expect(shuffled).toBeCloseTo(ordered as number, 10);
  });

  it("fails closed on NaN, negative values, and non-boolean hadRecentInput", () => {
    expect(computeCumulativeLayoutShift([shift(100, Number.NaN)], WINDOW_END)).toBeNull();
    expect(computeCumulativeLayoutShift([shift(100, -0.1)], WINDOW_END)).toBeNull();
    expect(computeCumulativeLayoutShift([shift(Number.NaN, 0.1)], WINDOW_END)).toBeNull();
    expect(computeCumulativeLayoutShift([{ startTime: 100, value: 0.1, hadRecentInput: "no" } as unknown as ReturnType<typeof shift>], WINDOW_END))
      .toBeNull();
  });
});
