import { describe, expect, it } from "vitest";
import type { PublicCheck } from "./public-scan-contract.js";
import {
  getPerformanceProfileEvidenceSummary,
  getPerformanceProfileScore,
  getPerformanceScore,
  getPerformanceScoreLabel,
} from "./performance-report-summary.js";

const completeEvidence = {
  mobileFcpMs: 1_820,
  mobileSpeedIndexMs: 2_200,
  mobileLcpMs: 2_700,
  mobileClsMilli: 120,
  mobileTbtMs: 220,
  mobileTtfbMs: 900,
  mobileTransferBytes: 2_000_000,
  mobileScore: 84,
  desktopFcpMs: 1_100,
  desktopLcpMs: 1_700,
  desktopClsMilli: 40,
  desktopTbtMs: 80,
  desktopTtfbMs: 300,
  desktopTransferBytes: 1_250_000,
  desktopScore: 92,
};

describe("performance report summary", () => {
  it("calculates the rounded mean only when both profiles have every required metric", () => {
    expect(getPerformanceScore([performanceCheck(completeEvidence)])).toBe(88);
    expect(getPerformanceScore([])).toBeNull();
    for (const key of [
      "mobileFcpMs", "mobileLcpMs", "mobileClsMilli", "mobileTbtMs", "mobileTtfbMs", "mobileTransferBytes", "mobileScore",
      "desktopFcpMs", "desktopLcpMs", "desktopClsMilli", "desktopTbtMs", "desktopTtfbMs", "desktopTransferBytes", "desktopScore",
    ]) {
      const partial = { ...completeEvidence };
      delete partial[key as keyof typeof partial];
      expect(getPerformanceScore([performanceCheck(partial)])).toBeNull();
    }
    expect(getPerformanceScore([performanceCheck({ ...completeEvidence, mobileScore: Number.NaN })])).toBeNull();
    expect(getPerformanceScore([performanceCheck({ ...completeEvidence, desktopTtfbMs: Number.POSITIVE_INFINITY })])).toBeNull();
  });

  it("reads a finite per-profile score independently of the rest of the metrics", () => {
    expect(getPerformanceProfileScore([performanceCheck({ mobileScore: 84 })], "mobile")).toBe(84);
    expect(getPerformanceProfileScore([performanceCheck({ desktopScore: 92 })], "desktop")).toBe(92);
    expect(getPerformanceProfileScore([performanceCheck({ mobileScore: Number.NaN })], "mobile")).toBeNull();
    expect(getPerformanceProfileScore([], "desktop")).toBeNull();
  });

  it("formats all mobile metrics in display order, with Spanish values and the ordered missing mask", () => {
    const summary = getPerformanceProfileEvidenceSummary([performanceCheck({
      ...completeEvidence,
      mobileDiagnosticCode: "browser_timeout",
      mobileMissingMetricsMask: (1 << 1) | (1 << 4) | (1 << 7),
    })], "mobile");
    expect(summary).toBe(
      "Móvil: FCP: 1820 ms · Speed Index: 2200 ms · LCP: 2700 ms · CLS: 0,120 · TBT: 220 ms · TTFB: 900 ms · Datos: 2.000.000 bytes (2000.0 kB) · Puntuación: 84/100 · Diagnóstico: tiempo de espera de Chromium agotado; faltan Speed Index, TBT, puntuación",
    );
  });

  it("formats desktop without Speed Index and keeps profile diagnostics for partial data", () => {
    expect(getPerformanceProfileEvidenceSummary([performanceCheck({
      desktopFcpMs: 1_100,
      desktopClsMilli: 40,
      desktopTtfbMs: 300,
      desktopTransferBytes: 950,
      desktopDiagnosticCode: "unrecognized_diagnostic",
      desktopMissingMetricsMask: (1 << 0) | (1 << 6),
    })], "desktop")).toBe(
      "Escritorio: FCP: 1100 ms · CLS: 0,040 · TTFB: 300 ms · Datos: 950 bytes (950 bytes) · Diagnóstico: falló la observación; faltan FCP, datos transferidos",
    );
    expect(getPerformanceProfileEvidenceSummary([performanceCheck({
      desktopDiagnosticCode: "request_budget_exceeded",
    })], "desktop")).toBe("Escritorio: límite de solicitudes alcanzado");
    expect(getPerformanceProfileEvidenceSummary([], "mobile")).toBe("Móvil: sin métricas publicadas");
  });

  it("labels aggregate and missing scores exactly", () => {
    expect(getPerformanceScoreLabel(88)).toBe("88/100 · media de móvil y escritorio");
    expect(getPerformanceScoreLabel(null)).toBe("Sin datos suficientes");
  });
});

function performanceCheck(evidence: Record<string, string | number | boolean>): PublicCheck {
  return {
    controlId: "DS-QUAL-02",
    status: "unknown",
    required: true,
    severity: "medium",
    observedAt: "2026-11-30T00:00:00Z",
    targetPath: "/",
    method: "GET",
    summary: "Test fixture",
    limitation: "Test fixture",
    evidence,
  };
}
