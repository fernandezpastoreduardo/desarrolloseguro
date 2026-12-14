import { describe, expect, it } from "vitest";
import { getPerformanceDiagnosticSummaries } from "./scan-performance-diagnostics.js";

describe("performance diagnostic summaries", () => {
  it.each([
    ["observation_budget_exhausted", "se agotó el presupuesto de observación"],
    ["observation_stopped_early", "la observación se detuvo antes de completar el perfil"],
    ["request_budget_exceeded", "se superó el presupuesto de solicitudes"],
    ["browser_timeout", "se agotó el tiempo de espera del navegador"],
    ["browser_observation_error", "falló la observación del navegador"],
  ])("maps the allowlisted diagnostic code %s to its established message", (code, message) => {
    expect(getPerformanceDiagnosticSummaries({ mobileDiagnosticCode: code })).toEqual([
      `Móvil: ${message}`,
    ]);
  });

  it("reports missing required metrics in the canonical metric order", () => {
    const allMetricsMask = (1 << 8) - 1;

    expect(getPerformanceDiagnosticSummaries({
      mobileDiagnosticCode: "required_measurement_missing",
      mobileMissingMetricsMask: allMetricsMask,
    })).toEqual([
      "Móvil: faltan FCP, Speed Index, LCP, CLS, TBT, TTFB, bytes transferidos, puntuación",
    ]);
  });

  it("includes only the set metric bits and omits the profile with no diagnostic", () => {
    const mask = (1 << 1) | (1 << 3) | (1 << 6);

    expect(getPerformanceDiagnosticSummaries({
      mobileDiagnosticCode: "required_measurement_missing",
      mobileMissingMetricsMask: mask,
    })).toEqual(["Móvil: faltan Speed Index, CLS, bytes transferidos"]);
  });

  it("orders mobile before desktop while preserving their independent diagnostics", () => {
    expect(getPerformanceDiagnosticSummaries({
      desktopDiagnosticCode: "browser_timeout",
      mobileDiagnosticCode: "observation_budget_exhausted",
    })).toEqual([
      "Móvil: se agotó el presupuesto de observación",
      "Escritorio: se agotó el tiempo de espera del navegador",
    ]);
  });

  it("uses safe fallbacks for unknown codes and missing masks without exposing raw text", () => {
    const privateMessage = "https://private.example/session?token=secret";

    expect(getPerformanceDiagnosticSummaries({
      mobileDiagnosticCode: privateMessage,
      desktopDiagnosticCode: "required_measurement_missing",
    })).toEqual([
      "Móvil: la medición no pudo completarse",
      "Escritorio: faltan mediciones requeridas",
    ]);
  });

  it("omits missing or non-string diagnostic codes", () => {
    expect(getPerformanceDiagnosticSummaries({
      mobileDiagnosticCode: 42,
      desktopMissingMetricsMask: 255,
    })).toEqual([]);
    expect(getPerformanceDiagnosticSummaries({})).toEqual([]);
  });
});
