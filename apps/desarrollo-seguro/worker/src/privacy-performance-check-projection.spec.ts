import { describe, expect, it } from "vitest";
import { projectPrivacyPerformanceCheck } from "./privacy-performance-check-projection.js";
import { projectionCheck, projectionObservation } from "./privacy-browser-projection-fixtures.js";

describe("projectPrivacyPerformanceCheck", () => {
  it("preserves the full public check shape while adding complete mobile and desktop metrics", () => {
    const check = projectionCheck("DS-QUAL-02");
    const result = projectPrivacyPerformanceCheck(check, projectionObservation({ performance: {
      profiles: [
        { profile: "mobile", status: "complete", fcpMs: 800, speedIndexMs: 1_000, lcpMs: 1_200, cls: 0.04, tbtMs: 45, ttfbMs: 100, transferBytes: 12_000, score: 94 },
        { profile: "desktop", status: "complete", fcpMs: 400, speedIndexMs: null, lcpMs: 700, cls: 0.01, tbtMs: 20, ttfbMs: 50, transferBytes: 8_000, score: 100 },
      ],
    } }));

    expect(result).toEqual({
      ...check,
      status: "pass",
      summary: "Respuesta inicial y perfiles de móvil y escritorio medidos.",
      evidence: {
        inspected: true, responseTimeMs: 700, responseBytes: 45_000, preserved: "value",
        mobileFcpMs: 800, mobileSpeedIndexMs: 1_000, mobileLcpMs: 1_200, mobileClsMilli: 40,
        mobileTbtMs: 45, mobileTtfbMs: 100, mobileTransferBytes: 12_000, mobileScore: 94,
        desktopFcpMs: 400, desktopLcpMs: 700, desktopClsMilli: 10, desktopTbtMs: 20,
        desktopTtfbMs: 50, desktopTransferBytes: 8_000, desktopScore: 100,
        mobileScoreModelVersion: "lighthouse-13.6.0",
      },
    });
  });

  it("keeps complete browser profiles usable when the independent HTTP probe exceeds its size limit", () => {
    const check = {
      ...projectionCheck("DS-QUAL-02"),
      evidence: { inspected: false, probeErrorCode: "response_size_limit_exceeded" },
    };
    const result = projectPrivacyPerformanceCheck(check, projectionObservation({ performance: {
      profiles: [
        { profile: "mobile", status: "complete", fcpMs: 800, speedIndexMs: 1_000, lcpMs: 1_200, cls: 0.04, tbtMs: 45, ttfbMs: 100, transferBytes: 12_000, score: 94 },
        { profile: "desktop", status: "complete", fcpMs: 400, speedIndexMs: null, lcpMs: 700, cls: 0.01, tbtMs: 20, ttfbMs: 50, transferBytes: 8_000, score: 100 },
      ],
    } }));

    expect(result).toMatchObject({
      status: "pass",
      summary: "Perfiles de móvil y escritorio medidos; la respuesta HTTP inicial no pudo medirse (response_size_limit_exceeded).",
      evidence: { inspected: false, probeErrorCode: "response_size_limit_exceeded", mobileScore: 94, desktopScore: 100 },
    });
  });

  it("retains partial metrics and diagnostic masks, but marks incomplete profiles unknown", () => {
    const result = projectPrivacyPerformanceCheck(projectionCheck("DS-QUAL-02"), projectionObservation({ performance: {
      profiles: [
        { profile: "mobile", status: "unknown", fcpMs: 900, speedIndexMs: 1_100, lcpMs: null, cls: 0.03, tbtMs: 70, ttfbMs: 150, transferBytes: 14_000, score: null,
          diagnostic: { code: "required_measurement_missing", missingMetrics: ["lcpMs", "score"] } },
        { profile: "desktop", status: "complete", fcpMs: 450, speedIndexMs: null, lcpMs: 800, cls: 0.01, tbtMs: 25, ttfbMs: 80, transferBytes: 10_000, score: 99 },
      ],
    } }));

    expect(result).toMatchObject({
      status: "unknown",
      evidence: {
        mobileFcpMs: 900, mobileSpeedIndexMs: 1_100, mobileClsMilli: 30, mobileTbtMs: 70,
        mobileTtfbMs: 150, mobileTransferBytes: 14_000, mobileDiagnosticCode: "required_measurement_missing",
        mobileMissingMetricsMask: 132, desktopFcpMs: 450, desktopLcpMs: 800, desktopScore: 99,
      },
    });
    expect(result?.evidence).not.toHaveProperty("mobileLcpMs");
    expect(result?.evidence).not.toHaveProperty("mobileScore");
    expect(result?.evidence).not.toHaveProperty("mobileScoreModelVersion");
  });

  it("fails a slow observed response even if both profiles are incomplete", () => {
    const check = { ...projectionCheck("DS-QUAL-02"), evidence: { ...projectionCheck("DS-QUAL-02").evidence, responseTimeMs: 2_501 } };
    const result = projectPrivacyPerformanceCheck(check, projectionObservation({ performance: {
      profiles: [
        { profile: "mobile", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null, tbtMs: null, ttfbMs: null, transferBytes: null, score: null },
        { profile: "desktop", status: "unknown", fcpMs: null, speedIndexMs: null, lcpMs: null, cls: null, tbtMs: null, ttfbMs: null, transferBytes: null, score: null },
      ],
    } }));

    expect(result).toMatchObject({
      status: "fail",
      summary: "Respuesta inicial: 2501 ms; supera el umbral de 2.500 ms.",
      evidence: { responseTimeMs: 2_501 },
    });
  });

  it("does not alter other checks or checks without performance evidence", () => {
    const privacyCheck = projectionCheck("DS-PRIV-05");
    const performanceCheck = projectionCheck("DS-QUAL-02");
    const observation = projectionObservation();
    expect(projectPrivacyPerformanceCheck(privacyCheck, observation)).toBeNull();
    expect(projectPrivacyPerformanceCheck(performanceCheck, observation)).toBeNull();
  });
});
