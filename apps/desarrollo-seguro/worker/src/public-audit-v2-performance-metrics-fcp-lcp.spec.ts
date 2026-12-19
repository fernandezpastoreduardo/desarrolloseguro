import { describe, expect, it } from "vitest";
import { computeFirstContentfulPaintMs, computeLargestContentfulPaintMs } from "./public-audit-v2-performance-metrics-fcp-lcp.js";

const WINDOW_END = 10_000;
const fcp = (startTime: number) => ({ name: "first-contentful-paint", startTime });

describe("computeFirstContentfulPaintMs", () => {
  it("returns the start time of the single first-contentful-paint entry", () => {
    expect(computeFirstContentfulPaintMs([{ name: "first-paint", startTime: 900 }, fcp(1_234.5)], WINDOW_END))
      .toBe(1_234.5);
  });

  it("returns null when there is no first-contentful-paint entry", () => {
    expect(computeFirstContentfulPaintMs([], WINDOW_END)).toBeNull();
    expect(computeFirstContentfulPaintMs([{ name: "first-paint", startTime: 900 }], WINDOW_END)).toBeNull();
  });

  it("returns null when the entry is ambiguous (more than one)", () => {
    expect(computeFirstContentfulPaintMs([fcp(100), fcp(200)], WINDOW_END)).toBeNull();
  });

  it("accepts an entry exactly at the window end and rejects one after it", () => {
    expect(computeFirstContentfulPaintMs([fcp(WINDOW_END)], WINDOW_END)).toBe(WINDOW_END);
    expect(computeFirstContentfulPaintMs([fcp(WINDOW_END + 0.1)], WINDOW_END)).toBeNull();
  });

  it("fails closed on NaN, negative or non-numeric start times, even in unrelated entries", () => {
    expect(computeFirstContentfulPaintMs([fcp(Number.NaN)], WINDOW_END)).toBeNull();
    expect(computeFirstContentfulPaintMs([fcp(-1)], WINDOW_END)).toBeNull();
    expect(computeFirstContentfulPaintMs([{ name: "first-paint", startTime: Number.NaN }, fcp(100)], WINDOW_END))
      .toBeNull();
    expect(computeFirstContentfulPaintMs([{ name: 7, startTime: 100 } as unknown as { name: string; startTime: number }], WINDOW_END))
      .toBeNull();
  });

  it("returns null when the input is not an array", () => {
    expect(computeFirstContentfulPaintMs(undefined as unknown as never[], WINDOW_END)).toBeNull();
  });
});

describe("computeLargestContentfulPaintMs", () => {
  it("uses the latest candidate inside the window", () => {
    expect(computeLargestContentfulPaintMs([{ startTime: 500 }, { startTime: 1_800 }, { startTime: 1_200 }], WINDOW_END))
      .toBe(1_800);
  });

  it("ignores candidates after the window end", () => {
    expect(computeLargestContentfulPaintMs([{ startTime: 700 }, { startTime: WINDOW_END + 1 }], WINDOW_END)).toBe(700);
  });

  it("returns null with no candidates or with only candidates after the window", () => {
    expect(computeLargestContentfulPaintMs([], WINDOW_END)).toBeNull();
    expect(computeLargestContentfulPaintMs([{ startTime: WINDOW_END + 5 }], WINDOW_END)).toBeNull();
  });

  it("returns the same value regardless of entry order", () => {
    const ordered = computeLargestContentfulPaintMs([{ startTime: 300 }, { startTime: 900 }], WINDOW_END);
    const shuffled = computeLargestContentfulPaintMs([{ startTime: 900 }, { startTime: 300 }], WINDOW_END);
    expect(shuffled).toBe(ordered);
    expect(shuffled).toBe(900);
  });

  it("fails closed on invalid candidates", () => {
    expect(computeLargestContentfulPaintMs([{ startTime: 400 }, { startTime: Number.NaN }], WINDOW_END)).toBeNull();
    expect(computeLargestContentfulPaintMs([{ startTime: -5 }], WINDOW_END)).toBeNull();
    expect(computeLargestContentfulPaintMs([{ startTime: Number.POSITIVE_INFINITY }], WINDOW_END)).toBeNull();
  });
});
