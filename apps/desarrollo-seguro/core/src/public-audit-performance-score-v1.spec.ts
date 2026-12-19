import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import { scoreScanPerformance, type ScanPerformanceMetrics } from "./scan-performance-score.js";
import { PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1, type PublicAuditPerformanceMetricsV1 } from "./public-audit-performance-measurement-v1.js";
import { scorePublicAuditPerformanceV1 } from "./public-audit-performance-score-v1.js";

const KEYS = ["fcpMs", "lcpMs", "tbtMs", "cls", "ttfbMs", "transferBytes"] as const;

/** Valores por métrica: límites exactos de V1, justo fuera de ellos, puntos medios, ceros y extremos. */
const GRID: Record<(typeof KEYS)[number], readonly number[]> = {
  fcpMs: [0, 0.5, 799.9, 800, 1_799, 1_800, 1_800.0001, 2_400, 2_999.9, 3_000, 10_000, 1e9],
  lcpMs: [0, 1, 2_499, 2_500, 2_500.5, 3_250, 3_999, 4_000, 4_001, 60_000, 1e9],
  tbtMs: [0, 0.1, 199.9, 200, 201, 400, 599, 600, 601, 1e9],
  cls: [0, 0.0001, 0.05, 0.0999, 0.1, 0.1001, 0.175, 0.2499, 0.25, 0.2501, 10, 1e6],
  ttfbMs: [0, 1, 799, 800, 801, 1_300, 1_799, 1_800, 1_801, 1e9],
  transferBytes: [0, 1, 1_599_999, 1_600_000, 1_600_001, 2_800_000, 3_999_999, 4_000_000, 4_000_001, 1e12],
};

function toV1(values: Record<(typeof KEYS)[number], number>): PublicAuditPerformanceMetricsV1 {
  return { ...values };
}

/** Mismo valor que V1 cuando se pasan las métricas directamente a `scoreScanPerformance`. */
function v1Score(metrics: ScanPerformanceMetrics): number | null {
  return scoreScanPerformance(metrics)?.score ?? null;
}

/** Generador determinista (LCG) para muestrear combinaciones de la rejilla sin depender de Math.random. */
function sampler(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

describe("scorePublicAuditPerformanceV1 parity with scan-performance-v1", () => {
  it("keeps the scoring version label of the V1 thresholds", () => {
    expect(PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1).toBe("scan-performance-v1");
  });

  it("matches scoreScanPerformance for every boundary value, one metric at a time", () => {
    const base = { fcpMs: 1_000, lcpMs: 2_000, tbtMs: 100, cls: 0.05, ttfbMs: 500, transferBytes: 1_000_000 };
    for (const key of KEYS) {
      for (const value of GRID[key]) {
        const input = { ...base, [key]: value };
        expect(scorePublicAuditPerformanceV1(toV1(input)), `${key}=${value}`).toBe(v1Score(input));
      }
    }
  });

  it("matches scoreScanPerformance on a deterministic sample of combined grid values", () => {
    const next = sampler(20261219);
    for (let index = 0; index < 20_000; index += 1) {
      const input = {} as Record<(typeof KEYS)[number], number>;
      for (const key of KEYS) {
        const values = GRID[key];
        input[key] = values[Math.floor(next() * values.length)] as number;
      }
      expect(scorePublicAuditPerformanceV1(toV1(input))).toBe(v1Score(input));
    }
  });

  it("matches V1 for every pair of boundary values across all metrics", () => {
    for (const a of KEYS) {
      for (const b of KEYS) {
        if (a === b) continue;
        for (const va of GRID[a]) {
          for (const vb of GRID[b]) {
            const input = { fcpMs: 1_500, lcpMs: 2_200, tbtMs: 150, cls: 0.08, ttfbMs: 600, transferBytes: 1_200_000, [a]: va, [b]: vb };
            expect(scorePublicAuditPerformanceV1(toV1(input))).toBe(v1Score(input));
          }
        }
      }
    }
  });

  it("pins the V1 thresholds: good values score 100, bad values score 0, midpoints score 50", () => {
    expect(scorePublicAuditPerformanceV1({ fcpMs: 1_800, lcpMs: 2_500, tbtMs: 200, cls: 0.1, ttfbMs: 800, transferBytes: 1_600_000 })).toBe(100);
    expect(scorePublicAuditPerformanceV1({ fcpMs: 3_000, lcpMs: 4_000, tbtMs: 600, cls: 0.25, ttfbMs: 1_800, transferBytes: 4_000_000 })).toBe(0);
    expect(scorePublicAuditPerformanceV1({ fcpMs: 2_400, lcpMs: 3_250, tbtMs: 400, cls: 0.175, ttfbMs: 1_300, transferBytes: 2_800_000 })).toBe(50);
  });

  it("returns null when any metric is null", () => {
    const measured = { fcpMs: 1_000, lcpMs: 2_000, tbtMs: 100, cls: 0.05, ttfbMs: 500, transferBytes: 1_000_000 };
    for (const key of KEYS) {
      expect(scorePublicAuditPerformanceV1({ ...measured, [key]: null })).toBeNull();
    }
  });

  it("returns null for non-finite or negative values, as V1 does", () => {
    const measured = { fcpMs: 1_000, lcpMs: 2_000, tbtMs: 100, cls: 0.05, ttfbMs: 500, transferBytes: 1_000_000 };
    expect(scorePublicAuditPerformanceV1({ ...measured, cls: Number.NaN })).toBeNull();
    expect(scorePublicAuditPerformanceV1({ ...measured, tbtMs: Number.POSITIVE_INFINITY })).toBeNull();
    expect(scorePublicAuditPerformanceV1({ ...measured, ttfbMs: -1 })).toBeNull();
  });
});

describe("core exports for performance scoring and contract", () => {
  it("exposes the V2 performance score function and contract constants from the index", () => {
    expect(typeof core.scorePublicAuditPerformanceV1).toBe("function");
    expect(core.PUBLIC_AUDIT_PERFORMANCE_SCORING_VERSION_V1).toBe("scan-performance-v1");
    expect(core.PUBLIC_AUDIT_PERFORMANCE_METRIC_KEYS_V1).toEqual(KEYS);
  });
});
