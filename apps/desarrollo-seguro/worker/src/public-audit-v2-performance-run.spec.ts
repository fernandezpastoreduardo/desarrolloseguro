import { describe, expect, it, vi } from "vitest";
import { parsePublicAuditPerformanceMeasurementsV1 } from "@desarrolloseguro/core";
import type { PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";
import {
  notMeasuredPerformanceRows,
  runPublicAuditV2PerformanceRun,
  runPublicAuditV2PerformanceRunDetailed,
} from "./public-audit-v2-performance-run.js";

/*
 * Ejecución de la etapa dentro del ejecutor (tarea 7b). Dobles del navegador y del colector: sin Chromium. La prueba
 * real está en el recorrido V2 con Chromium (public-audit-v2-browser-wiring.integration.spec.ts).
 */

const REFS = { mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10", desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc" };
const OBSERVED_AT = "2026-12-19T10:00:00.000Z";
const PROXY = "http://10.0.0.5:3128";
const USAGE = { requests: 4, receivedBytes: 2_000, elapsedMs: 0 };

function measured(profile: PerformanceBudgetProfile): PublicAuditV2PerformanceProfileResult {
  return {
    status: "measured",
    profile,
    throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
    usage: USAGE,
    metrics: { fcpMs: 300, lcpMs: 500, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: 100_000 },
  };
}

/** Navegador de doble: registra el cierre y no abre nada. */
function fakeBrowser() {
  const close = vi.fn(async () => undefined);
  const launcher = vi.fn(async () => ({ close, newContext: vi.fn(), contexts: () => [] }) as never);
  return { close, launcher };
}

const run = (overrides: Partial<Parameters<typeof runPublicAuditV2PerformanceRun>[0]> = {}) => {
  const refs = [REFS.mobile, REFS.desktop];
  return runPublicAuditV2PerformanceRun({
    targetUrl: "https://example.org/",
    proxyUrl: PROXY,
    observedAt: () => OBSERVED_AT,
    createEvidenceRef: () => refs.shift() ?? "",
    now: () => 0,
    ...overrides,
  });
};

describe("runPublicAuditV2PerformanceRun", () => {
  it("devuelve las dos filas de la etapa, cierra el navegador y valida con el parser de core", async () => {
    const { launcher, close } = fakeBrowser();
    const collectProfile = vi.fn(async (options: { settings: { throttlingLabel: string } }) => measured(
      options.settings.throttlingLabel === "none" ? "desktop" : "mobile",
    ));

    const rows = await run({ launcher, collectProfile: collectProfile as never });

    expect(launcher).toHaveBeenCalledWith(expect.objectContaining({ headless: true, proxy: expect.objectContaining({ server: PROXY }) }));
    expect(collectProfile).toHaveBeenCalledTimes(2);
    expect(rows.map(({ profile, evidenceRef, status }) => ({ profile, evidenceRef, status }))).toEqual([
      { profile: "mobile", evidenceRef: REFS.mobile, status: "measured" },
      { profile: "desktop", evidenceRef: REFS.desktop, status: "measured" },
    ]);
    expect(() => parsePublicAuditPerformanceMeasurementsV1(rows, { evidenceRefs: [REFS.mobile, REFS.desktop] })).not.toThrow();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("el resultado detallado conserva el diagnóstico de cada perfil (código de fallo y clase de error)", async () => {
    const { launcher } = fakeBrowser();
    const collectProfile = vi.fn(async (options: { settings: { profile: PerformanceBudgetProfile } }) => ({
      status: "not_measured_failed" as const,
      profile: options.settings.profile,
      throttling: PERFORMANCE_COLLECTOR_PROFILES[options.settings.profile].throttlingLabel,
      usage: USAGE,
      failureCode: "time_limit" as const,
      errorClass: "timeout" as const,
      captureIssue: null,
      missingMetrics: [],
    }));

    const detailed = await runPublicAuditV2PerformanceRunDetailed({
      targetUrl: "https://example.org/",
      proxyUrl: PROXY,
      observedAt: () => OBSERVED_AT,
      createEvidenceRef: () => REFS.mobile,
      now: () => 0,
      launcher: launcher as never,
      collectProfile: collectProfile as never,
    });

    expect(detailed.diagnostics.map(({ profile, code, failureCode, errorClass }) => ({ profile, code, failureCode, errorClass }))).toEqual([
      { profile: "mobile", code: "collector_failed", failureCode: "time_limit", errorClass: "timeout" },
      { profile: "desktop", code: "collector_failed", failureCode: "time_limit", errorClass: "timeout" },
    ]);
    expect(detailed.rows).toHaveLength(2);
  });

  it("si la ejecución falla, cada perfil recibe el diagnóstico run_failed sin mensaje", async () => {
    const launcher = vi.fn(async () => {
      throw new Error("chromium exploded with http://secret.example/path");
    });

    const detailed = await runPublicAuditV2PerformanceRunDetailed({
      targetUrl: "https://example.org/",
      proxyUrl: PROXY,
      observedAt: () => OBSERVED_AT,
      createEvidenceRef: () => REFS.mobile,
      now: () => 0,
      launcher: launcher as never,
    });

    expect(detailed.diagnostics.map(({ profile, code }) => ({ profile, code }))).toEqual([
      { profile: "mobile", code: "run_failed" },
      { profile: "desktop", code: "run_failed" },
    ]);
    expect(JSON.stringify(detailed.diagnostics)).not.toContain("secret.example");
  });

  it("si el navegador no se lanza, devuelve dos filas not_measured_failed sin lanzar", async () => {
    const launcher = vi.fn(async () => {
      throw new Error("chromium exploded with http://secret.example/path");
    });

    const rows = await run({ launcher: launcher as never });

    expect(rows).toEqual(notMeasuredPerformanceRows(REFS, OBSERVED_AT));
    expect(rows.every(({ status, score }) => status === "not_measured_failed" && score === null)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("secret.example");
  });

  it("si el colector lanza, la etapa se convierte en filas not_measured_failed y el navegador se cierra", async () => {
    const { launcher, close } = fakeBrowser();

    const rows = await run({
      launcher,
      collectProfile: async () => {
        throw new Error("boom");
      },
    });

    expect(rows.map(({ status }) => status)).toEqual(["not_measured_failed", "not_measured_failed"]);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("si el cierre del navegador falla, las filas medidas siguen publicándose", async () => {
    const { launcher, close } = fakeBrowser();
    close.mockRejectedValueOnce(new Error("close failed"));

    const rows = await run({
      launcher,
      collectProfile: async (options) => measured(options.settings.throttlingLabel === "none" ? "desktop" : "mobile"),
    });

    expect(rows.map(({ status }) => status)).toEqual(["measured", "measured"]);
  });
});

describe("notMeasuredPerformanceRows", () => {
  it("genera una fila por perfil, en orden móvil y escritorio, sin métricas ni puntuación", () => {
    const rows = notMeasuredPerformanceRows(REFS, OBSERVED_AT);

    expect(rows.map(({ profile, throttling, evidenceRef }) => ({ profile, throttling, evidenceRef }))).toEqual([
      { profile: "mobile", throttling: "mobile_slow_4g_cpu4x", evidenceRef: REFS.mobile },
      { profile: "desktop", throttling: "none", evidenceRef: REFS.desktop },
    ]);
    expect(parsePublicAuditPerformanceMeasurementsV1(rows, { evidenceRefs: [REFS.mobile, REFS.desktop] })).toHaveLength(2);
  });
});
