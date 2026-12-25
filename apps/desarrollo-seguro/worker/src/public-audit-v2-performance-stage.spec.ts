import { describe, expect, it } from "vitest";
import {
  parsePublicAuditPerformanceMeasurementsV1,
  parsePublicAuditPerformanceMeasurementV1,
} from "@desarrolloseguro/core";
import { PublicAuditV2PerformanceBudgetInputError, type PerformanceBudgetProfile } from "./public-audit-v2-performance-budget-types.js";
import type { PublicAuditV2PerformanceCollectorOptions } from "./public-audit-v2-performance-collector.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import type { PerformanceSessionPort } from "./public-audit-v2-performance-collector-session.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";
import { runPublicAuditV2PerformanceStage, type PublicAuditV2PerformanceStageOptions } from "./public-audit-v2-performance-stage.js";

/*
 * Pruebas del orquestador con dobles del colector (un perfil medido, presupuesto agotado, fallo o error) y reloj
 * inyectado. No hay navegador: la parte real del colector la cubren sus propias pruebas.
 */

const EVIDENCE: Record<PerformanceBudgetProfile, string> = {
  mobile: "3f0c9a52-1d7e-4b8a-9c3e-2a6f5d4b1e10",
  desktop: "8d1e2f3a-4b5c-4d6e-8f70-123456789abc",
};
const OBSERVED: string[] = ["2026-12-19T10:00:00.000Z", "2026-12-19T10:01:00.000Z"];
const USAGE = { requests: 4, receivedBytes: 2_000, elapsedMs: 0 };

/**
 * Ejecuta la etapa y pasa su salida por el parser público de core: cada fila por separado y el conjunto de dos
 * (cardinalidad, perfiles sin repetir). Si el parser rechaza algo, la prueba falla.
 */
async function runAndParse(stageOptions: PublicAuditV2PerformanceStageOptions) {
  const result = await runPublicAuditV2PerformanceStage(stageOptions);
  const evidenceRefs = [EVIDENCE.mobile, EVIDENCE.desktop];
  for (const row of result.rows) parsePublicAuditPerformanceMeasurementV1(row, { evidenceRefs });
  parsePublicAuditPerformanceMeasurementsV1(result.rows, { evidenceRefs });
  return result;
}

type Behavior = (options: PublicAuditV2PerformanceCollectorOptions) => Promise<PublicAuditV2PerformanceProfileResult>;

function measured(profile: PerformanceBudgetProfile): PublicAuditV2PerformanceProfileResult {
  return {
    status: "measured",
    profile,
    throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
    usage: USAGE,
    metrics: { fcpMs: 300, lcpMs: 500, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: 100_000 },
  };
}

function budgetExhausted(profile: PerformanceBudgetProfile): PublicAuditV2PerformanceProfileResult {
  return {
    status: "not_measured_budget",
    profile,
    throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
    usage: USAGE,
    dimension: "requests",
  };
}

function failed(profile: PerformanceBudgetProfile): PublicAuditV2PerformanceProfileResult {
  return {
    status: "not_measured_failed",
    profile,
    throttling: PERFORMANCE_COLLECTOR_PROFILES[profile].throttlingLabel,
    usage: USAGE,
    failureCode: "navigation_failed",
    errorClass: "timeout",
    captureIssue: null,
    missingMetrics: [],
  };
}

function options(
  behaviors: Partial<Record<PerformanceBudgetProfile, Behavior>>,
  overrides: Partial<PublicAuditV2PerformanceStageOptions> = {},
) {
  const calls: PerformanceBudgetProfile[] = [];
  const clock = { now: 1_000 };
  const collectProfile = async (collectorOptions: PublicAuditV2PerformanceCollectorOptions) => {
    const profile = collectorOptions.settings.profile;
    calls.push(profile);
    const behavior = behaviors[profile] ?? ((o) => Promise.resolve(measured(o.settings.profile)));
    return behavior(collectorOptions);
  };
  let observedIndex = 0;
  const stageOptions: PublicAuditV2PerformanceStageOptions = {
    targetUrl: "https://example.org/",
    sessions: {} as PerformanceSessionPort,
    now: () => clock.now,
    observedAt: () => OBSERVED[observedIndex++] ?? "2026-12-19T23:59:59.000Z",
    evidenceRefs: EVIDENCE,
    collectProfile,
    ...overrides,
  };
  return { stageOptions, calls, clock };
}

describe("runPublicAuditV2PerformanceStage", () => {
  it("devuelve exactamente dos filas en el orden del contrato cuando ambos perfiles se miden", async () => {
    const { stageOptions, calls } = options({});

    const result = await runAndParse(stageOptions);

    expect(result.rows.map((row) => row.profile)).toEqual(["mobile", "desktop"]);
    expect(result.rows.map((row) => row.status)).toEqual(["measured", "measured"]);
    expect(result.rows.map((row) => row.throttling)).toEqual(["mobile_slow_4g_cpu4x", "none"]);
    expect(result.diagnostics.map((d) => d.code)).toEqual(["measured", "measured"]);
    expect(calls).toEqual(["mobile", "desktop"]);
  });

  it("asigna a cada fila su referencia de evidencia y su instante de observación inyectados", async () => {
    const { stageOptions } = options({});

    const result = await runAndParse(stageOptions);

    expect(result.rows[0].evidenceRef).toBe(EVIDENCE.mobile);
    expect(result.rows[1].evidenceRef).toBe(EVIDENCE.desktop);
    expect(result.rows[0].observedAt).toBe(OBSERVED[0]);
    expect(result.rows[1].observedAt).toBe(OBSERVED[1]);
  });

  it("un presupuesto agotado en móvil no oculta la medición de escritorio", async () => {
    const { stageOptions } = options({ mobile: async (o) => budgetExhausted(o.settings.profile) });

    const result = await runAndParse(stageOptions);

    expect(result.rows[0]).toMatchObject({ profile: "mobile", status: "not_measured_budget", score: null });
    expect(result.rows[1]).toMatchObject({ profile: "desktop", status: "measured" });
    expect(result.rows[1].score).not.toBeNull();
    expect(result.diagnostics[0]).toMatchObject({ code: "budget_exhausted", budgetDimension: "requests" });
    expect(result.diagnostics[1].code).toBe("measured");
  });

  it("un fallo en escritorio no oculta la medición de móvil", async () => {
    const { stageOptions } = options({ desktop: async (o) => failed(o.settings.profile) });

    const result = await runAndParse(stageOptions);

    expect(result.rows[0].status).toBe("measured");
    expect(result.rows[1]).toMatchObject({ profile: "desktop", status: "not_measured_failed", score: null });
    expect(result.diagnostics[1]).toMatchObject({ code: "collector_failed", failureCode: "navigation_failed", errorClass: "timeout" });
  });

  it("si ambos perfiles fallan, devuelve las dos filas sin lanzar y sin valores por defecto", async () => {
    const { stageOptions } = options({
      mobile: async (o) => failed(o.settings.profile),
      desktop: async (o) => budgetExhausted(o.settings.profile),
    });

    const result = await runAndParse(stageOptions);

    expect(result.rows.map((row) => row.status)).toEqual(["not_measured_failed", "not_measured_budget"]);
    expect(result.rows.every((row) => row.score === null)).toBe(true);
    expect(result.rows.every((row) => Object.values(row.metrics).every((value) => value === null))).toBe(true);
  });

  it("un error inesperado del colector se convierte en not_measured_failed sin copiar el mensaje", async () => {
    const { stageOptions } = options({
      mobile: async () => {
        throw new Error("fallo en https://sitio-privado.example/ruta?token=abc");
      },
    });

    const result = await runAndParse(stageOptions);

    expect(result.rows[0]).toMatchObject({ profile: "mobile", status: "not_measured_failed", score: null });
    expect(result.rows[1].status).toBe("measured");
    expect(result.diagnostics[0]).toMatchObject({ code: "collector_threw", usage: null });
    expect(JSON.stringify(result.diagnostics)).not.toContain("sitio-privado");
    expect(JSON.stringify(result.diagnostics)).not.toContain("token");
  });

  it("un error de entrada del presupuesto (reloj que retrocede) se conserva como código cerrado", async () => {
    const { stageOptions } = options({
      desktop: async () => {
        throw new PublicAuditV2PerformanceBudgetInputError("time_went_backwards", "reloj");
      },
    });

    const result = await runAndParse(stageOptions);

    expect(result.rows[1]).toMatchObject({ profile: "desktop", status: "not_measured_failed", score: null });
    expect(result.diagnostics[1]).toMatchObject({ code: "budget_input_invalid", budgetInputErrorCode: "time_went_backwards" });
    expect(result.rows[0].status).toBe("measured");
  });

  it("una medición con una métrica no válida no se publica como measured y su diagnóstico lo indica", async () => {
    const { stageOptions } = options({
      mobile: async (o) => ({ ...measured(o.settings.profile), metrics: { fcpMs: -5, lcpMs: 500, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: 100_000 } }),
    });

    const result = await runAndParse(stageOptions);

    expect(result.rows[0]).toMatchObject({ status: "not_measured_failed", score: null });
    expect(result.diagnostics[0]).toMatchObject({ code: "score_unavailable", status: "not_measured_failed" });
  });

  it("una métrica ausente del colector produce not_measured_failed con la lista de métricas que faltan", async () => {
    const { stageOptions } = options({
      desktop: async (o) => ({ ...failed(o.settings.profile), failureCode: "incomplete_metrics", errorClass: null, missingMetrics: ["lcpMs"] }),
    });

    const result = await runAndParse(stageOptions);

    expect(result.rows[1]).toMatchObject({ status: "not_measured_failed", score: null });
    expect(result.diagnostics[1]).toMatchObject({ code: "collector_failed", failureCode: "incomplete_metrics", missingMetrics: ["lcpMs"] });
  });

  it("abre el presupuesto de cada perfil con el reloj inyectado y registra el consumo de la etapa", async () => {
    const remainingSeen: number[] = [];
    const profilesSeen: PerformanceBudgetProfile[] = [];
    const { stageOptions, clock } = options({
      mobile: async (o) => {
        o.budget.recordRequest();
        o.budget.recordRequest();
        clock.now = 10_000;
        return measured(o.settings.profile);
      },
      desktop: async (o) => {
        clock.now = 12_000;
        // El presupuesto de escritorio arranca en 10 000 ms: a los 12 000 le quedan 63 000 ms de los 65 000.
        remainingSeen.push(o.budget.remainingTimeMs(clock.now));
        profilesSeen.push(o.budget.profile);
        o.budget.recordRequest();
        return measured(o.settings.profile);
      },
    });

    const result = await runAndParse(stageOptions);

    expect(remainingSeen).toEqual([63_000]);
    expect(profilesSeen).toEqual(["desktop"]);
    expect(result.stageUsage).toEqual({ requests: 3, receivedBytes: 0 });
    expect(result.diagnostics.map((d) => d.code)).toEqual(["measured", "measured"]);
  });

  it("valida la configuración de cupos antes de medir y no llama al colector", async () => {
    const { stageOptions, calls } = options({}, { limits: { profileMaxRequests: 0 } });

    await expect(runPublicAuditV2PerformanceStage(stageOptions)).rejects.toMatchObject({ code: "invalid_limit" });
    expect(calls).toEqual([]);
  });
});
