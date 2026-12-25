import type {
  PublicAuditNotMeasuredPerformanceV1,
  PublicAuditMeasuredPerformanceV1,
  PublicAuditPartialPerformanceV1,
  PublicAuditPerformanceProfileV1,
} from "@desarrolloseguro/core/public-audit-performance-measurement-v1";

const EVIDENCE_REF = { mobile: "7c1f3a52-0b8e-4d6a-9a41-2e5d8f10b3c7", desktop: "b9e0d4c6-51a7-4f3b-8c2d-6a1e90f7d245" } as const;

const MEASURED = {
  mobile: { fcpMs: 2140, lcpMs: 3420, tbtMs: 310, cls: 0.08, ttfbMs: 640, transferBytes: 1_834_221 },
  desktop: { fcpMs: 870, lcpMs: 1630, tbtMs: 0, cls: 0.02, ttfbMs: 410, transferBytes: 1_790_442 },
} as const;

const base = (profile: PublicAuditPerformanceProfileV1) => ({
  evidenceRef: EVIDENCE_REF[profile],
  profile,
  throttling: profile === "mobile" ? ("mobile_slow_4g_cpu4x" as const) : ("none" as const),
  observedAt: profile === "mobile" ? "2026-12-22T10:43:11.000Z" : "2026-12-22T10:43:48.000Z",
  scoringVersion: "scan-performance-v1" as const,
});

export function measuredPerformance(
  profile: PublicAuditPerformanceProfileV1,
  metrics: Partial<PublicAuditMeasuredPerformanceV1["metrics"]> = {},
): PublicAuditMeasuredPerformanceV1 {
  return { ...base(profile), status: "measured", metrics: { ...MEASURED[profile], ...metrics }, score: profile === "mobile" ? 72 : 94 };
}

export function notMeasuredPerformance(
  profile: PublicAuditPerformanceProfileV1,
  status: PublicAuditNotMeasuredPerformanceV1["status"],
): PublicAuditNotMeasuredPerformanceV1 {
  return {
    ...base(profile),
    status,
    metrics: { fcpMs: null, lcpMs: null, tbtMs: null, cls: null, ttfbMs: null, transferBytes: null },
    score: null,
  };
}

export function partialPerformance(profile: PublicAuditPerformanceProfileV1): PublicAuditPartialPerformanceV1 {
  return {
    ...base(profile),
    status: "measured_partial",
    metrics: { fcpMs: 2140, lcpMs: 39_200, tbtMs: 676, cls: 0.03, ttfbMs: 640, transferBytes: null },
    score: null,
  };
}

export const PERFORMANCE_CASES = {
  partial: () => [partialPerformance("mobile"), measuredPerformance("desktop")],
  both: () => [measuredPerformance("mobile"), measuredPerformance("desktop")],
  budget: () => [measuredPerformance("mobile"), notMeasuredPerformance("desktop", "not_measured_budget")],
  failed: () => [notMeasuredPerformance("mobile", "not_measured_failed"), measuredPerformance("desktop")],
  none: () => [notMeasuredPerformance("mobile", "not_measured_failed"), notMeasuredPerformance("desktop", "not_measured_budget")],
} as const;

export type PerformanceCaseId = keyof typeof PERFORMANCE_CASES;
