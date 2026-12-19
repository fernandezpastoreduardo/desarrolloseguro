import { describe, expect, it } from "vitest";
import { computePublicAuditV2PerformanceMetrics } from "./public-audit-v2-performance-metrics-aggregate.js";
import type { PublicAuditV2PerformanceMetricsInput } from "./public-audit-v2-performance-metrics-types.js";

/** Entradas sintéticas coherentes: load en 2 000 ms, ventana hasta 7 000 ms. */
function syntheticInput(overrides: Partial<PublicAuditV2PerformanceMetricsInput> = {}): PublicAuditV2PerformanceMetricsInput {
  return {
    loadEventEndMs: 2_000,
    paints: [{ name: "first-contentful-paint", startTime: 800 }],
    largestContentfulPaints: [{ startTime: 1_200 }, { startTime: 1_500 }],
    layoutShifts: [
      { startTime: 1_000, value: 0.05, hadRecentInput: false },
      { startTime: 1_100, value: 0.5, hadRecentInput: true },
    ],
    longTasks: [{ startTime: 900, duration: 150 }],
    navigations: [{ startTime: 0, responseStart: 300 }],
    finishedRequests: [{ receivedBytes: 1_000 }, { receivedBytes: 2_500 }],
    ...overrides,
  };
}

describe("computePublicAuditV2PerformanceMetrics", () => {
  it("computes the six contract metrics from synthetic entries", () => {
    expect(computePublicAuditV2PerformanceMetrics(syntheticInput())).toEqual({
      fcpMs: 800,
      lcpMs: 1_500,
      tbtMs: 100,
      cls: 0.05,
      ttfbMs: 300,
      transferBytes: 3_500,
    });
  });

  it("returns exactly the contract keys", () => {
    expect(Object.keys(computePublicAuditV2PerformanceMetrics(syntheticInput())).sort())
      .toEqual(["cls", "fcpMs", "lcpMs", "tbtMs", "transferBytes", "ttfbMs"]);
  });

  it("uses the window end at load + 5 s: a LCP after it is not counted", () => {
    const metrics = computePublicAuditV2PerformanceMetrics(syntheticInput({
      largestContentfulPaints: [{ startTime: 1_500 }, { startTime: 7_001 }],
    }));
    expect(metrics.lcpMs).toBe(1_500);
  });

  it("gives null for the window-dependent metrics when loadEventEndMs is invalid, keeping TTFB and weight", () => {
    const metrics = computePublicAuditV2PerformanceMetrics(syntheticInput({ loadEventEndMs: Number.NaN }));
    expect(metrics).toEqual({
      fcpMs: null,
      lcpMs: null,
      tbtMs: null,
      cls: null,
      ttfbMs: 300,
      transferBytes: 3_500,
    });
  });

  it("makes each metric null on its own when its entries are missing or invalid", () => {
    const metrics = computePublicAuditV2PerformanceMetrics(syntheticInput({
      paints: [],
      navigations: [],
      finishedRequests: [{ receivedBytes: -1 }],
    }));
    expect(metrics.fcpMs).toBeNull();
    expect(metrics.tbtMs).toBeNull();
    expect(metrics.ttfbMs).toBeNull();
    expect(metrics.transferBytes).toBeNull();
    expect(metrics.lcpMs).toBe(1_500);
    expect(metrics.cls).toBe(0.05);
  });

  it("returns 0 for CLS and TBT and null for LCP when the page has no shifts, tasks or candidates", () => {
    const metrics = computePublicAuditV2PerformanceMetrics(syntheticInput({
      largestContentfulPaints: [],
      layoutShifts: [],
      longTasks: [],
    }));
    expect(metrics.lcpMs).toBeNull();
    expect(metrics.cls).toBe(0);
    expect(metrics.tbtMs).toBe(0);
  });

  it("does not depend on the order of the entries", () => {
    const ordered = computePublicAuditV2PerformanceMetrics(syntheticInput({
      largestContentfulPaints: [{ startTime: 1_200 }, { startTime: 1_500 }],
    }));
    const shuffled = computePublicAuditV2PerformanceMetrics(syntheticInput({
      largestContentfulPaints: [{ startTime: 1_500 }, { startTime: 1_200 }],
    }));
    expect(shuffled).toEqual(ordered);
  });
});
