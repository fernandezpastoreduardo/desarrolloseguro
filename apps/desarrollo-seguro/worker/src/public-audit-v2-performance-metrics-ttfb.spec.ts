import { describe, expect, it } from "vitest";
import { computeTimeToFirstByteMs } from "./public-audit-v2-performance-metrics-ttfb.js";

describe("computeTimeToFirstByteMs", () => {
  it("returns responseStart minus startTime of the navigation entry", () => {
    expect(computeTimeToFirstByteMs([{ startTime: 0, responseStart: 642.25 }])).toBe(642.25);
    expect(computeTimeToFirstByteMs([{ startTime: 100, responseStart: 350 }])).toBe(250);
  });

  it("returns 0 when responseStart equals startTime", () => {
    expect(computeTimeToFirstByteMs([{ startTime: 0, responseStart: 0 }])).toBe(0);
  });

  it("returns null without a navigation entry or with more than one", () => {
    expect(computeTimeToFirstByteMs([])).toBeNull();
    expect(computeTimeToFirstByteMs([{ startTime: 0, responseStart: 10 }, { startTime: 0, responseStart: 20 }])).toBeNull();
  });

  it("fails closed when responseStart is before startTime", () => {
    expect(computeTimeToFirstByteMs([{ startTime: 100, responseStart: 50 }])).toBeNull();
  });

  it("fails closed on NaN or negative values", () => {
    expect(computeTimeToFirstByteMs([{ startTime: 0, responseStart: Number.NaN }])).toBeNull();
    expect(computeTimeToFirstByteMs([{ startTime: Number.NaN, responseStart: 10 }])).toBeNull();
    expect(computeTimeToFirstByteMs([{ startTime: -1, responseStart: 10 }])).toBeNull();
    expect(computeTimeToFirstByteMs([{ startTime: 0, responseStart: -10 }])).toBeNull();
  });
});
