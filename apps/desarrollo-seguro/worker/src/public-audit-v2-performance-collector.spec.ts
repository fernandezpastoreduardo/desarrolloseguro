import { describe, expect, it } from "vitest";
import { collectPublicAuditV2PerformanceProfile } from "./public-audit-v2-performance-collector.js";
import type {
  PerformanceProfileSession,
  PerformanceProfileSessionOptions,
  PerformanceSessionPort,
  PerformanceCaptureReading,
} from "./public-audit-v2-performance-collector-session.js";
import { PERFORMANCE_COLLECTOR_PROFILES, type PerformanceCollectorProfileSettings } from "./public-audit-v2-performance-collector-profiles.js";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import type { PerformanceBudgetLimits } from "./public-audit-v2-performance-budget-types.js";

/*
 * Dobles de sesión y de reloj: el colector se prueba sin navegador. La parte real (Chromium) va en
 * public-audit-v2-performance-collector.chromium.integration.spec.ts.
 */

type Clock = { now: number };

function sinksOf(state: { options: PerformanceProfileSessionOptions | undefined }): PerformanceProfileSessionOptions {
  if (state.options === undefined) throw new Error("sesión no abierta");
  return state.options;
}

type Script = {
  limits?: Partial<PerformanceBudgetLimits>;
  settings?: PerformanceCollectorProfileSettings;
  targetUrl?: string;
  openError?: Error;
  throttleError?: Error;
  /** Avanza el reloj, consume cupos y puede lanzar. Recibe los sumideros del colector. */
  navigate?: (sinks: PerformanceProfileSessionOptions, timeoutMs: number, clock: Clock) => Promise<void>;
  capture?: () => PerformanceCaptureReading;
  closeError?: Error;
};

const LOAD_AT_MS = 1_000;

/** Lectura válida: FCP 300, LCP 500, CLS 0,05, TBT 70 (400 ms de tarea de 120 ms, menos 50), TTFB 40. */
const VALID_RAW = {
  observedTypes: ["paint", "largest-contentful-paint", "layout-shift", "longtask"],
  paints: [{ name: "first-contentful-paint", startTime: 300 }],
  largestContentfulPaints: [{ startTime: 500 }],
  layoutShifts: [{ startTime: 1500, value: 0.05, hadRecentInput: false }],
  longTasks: [{ startTime: 400, duration: 120 }],
  navigations: [{ startTime: 0, responseStart: 40, loadEventEnd: LOAD_AT_MS }],
};

function run(script: Script = {}) {
  const clock: Clock = { now: 0 };
  const settings = script.settings ?? PERFORMANCE_COLLECTOR_PROFILES.mobile;
  const limits = createPerformanceBudgetLimits(script.limits);
  const budget = new PublicAuditV2PerformanceStageBudget(limits).openProfile(settings.profile, 0);
  const state = { opened: 0, closed: 0, throttled: 0, navigations: [] as number[], options: undefined as PerformanceProfileSessionOptions | undefined };

  const session: PerformanceProfileSession = {
    applyThrottling: async () => {
      state.throttled += 1;
      if (script.throttleError) throw script.throttleError;
    },
    navigate: async (_url, timeoutMs) => {
      state.navigations.push(timeoutMs);
      if (script.navigate) {
        await script.navigate(state.options as PerformanceProfileSessionOptions, timeoutMs, clock);
      } else {
        // El documento siempre cuenta como petición terminada; sin ella el peso sale null (fail-closed).
        sinksOf(state).bytes.recordReceivedBytes(1_000);
        clock.now += LOAD_AT_MS;
      }
    },
    waitMs: async (ms) => {
      clock.now += ms;
    },
    readCapture: async () => (script.capture ? script.capture() : { raw: VALID_RAW, byteCountsComplete: true }),
    close: async () => {
      state.closed += 1;
      if (script.closeError) throw script.closeError;
    },
  };
  const sessions: PerformanceSessionPort = {
    openProfileSession: async (options) => {
      state.opened += 1;
      state.options = options;
      if (script.openError) throw script.openError;
      return session;
    },
  };
  const collect = () =>
    collectPublicAuditV2PerformanceProfile({
      settings,
      targetUrl: script.targetUrl ?? "http://fixture.example.net/",
      sessions,
      budget,
      now: () => clock.now,
    });
  return { collect, state, budget, clock };
}

describe("colector de un perfil (tarea 6, punto d)", () => {
  it("una medición completa devuelve las seis métricas y el consumo, y cierra el contexto", async () => {
    const harness = run({
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(1_000);
        sinks.bytes.recordReceivedBytes(500);
        sinks.requests.countRequest();
        clock.now += LOAD_AT_MS;
      },
    });
    const result = await harness.collect();
    expect(result).toMatchObject({
      status: "measured",
      profile: "mobile",
      throttling: "mobile_slow_4g_cpu4x",
      metrics: { fcpMs: 300, lcpMs: 500, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: 1_500 },
      usage: { requests: 1, receivedBytes: 1_500 },
    });
    expect(harness.state.throttled).toBe(1);
    expect(harness.state.closed).toBe(1);
  });

  it("el escritorio se etiqueta sin limitación y no altera las métricas", async () => {
    const harness = run({ settings: PERFORMANCE_COLLECTOR_PROFILES.desktop });
    expect(await harness.collect()).toMatchObject({ status: "measured", profile: "desktop", throttling: "none" });
  });

  it("pasa a la sesión el perfil, el hostname del objetivo y los sumideros del presupuesto", async () => {
    const harness = run();
    await harness.collect();
    expect(harness.state.options?.targetHostname).toBe("fixture.example.net");
    expect(harness.state.options?.settings).toBe(PERFORMANCE_COLLECTOR_PROFILES.mobile);
  });

  it("pide navegar con el tiempo restante del perfil", async () => {
    const harness = run();
    await harness.collect();
    expect(harness.state.navigations).toEqual([100_000]);
  });

  it("una URL de destino no válida devuelve invalid_target sin abrir sesión", async () => {
    const harness = run({ targetUrl: "ftp://fixture.example.net/" });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "invalid_target" });
    expect(harness.state.opened).toBe(0);
  });

  it("un fallo al abrir la sesión devuelve session_open_failed sin cerrar nada", async () => {
    const harness = run({ openError: new Error("no browser") });
    expect(await harness.collect()).toMatchObject({
      status: "not_measured_failed",
      failureCode: "session_open_failed",
      errorClass: "other",
    });
    expect(harness.state.closed).toBe(0);
  });

  it("un fallo de limitación devuelve throttling_failed y cierra el contexto", async () => {
    const harness = run({ throttleError: new Error("cdp") });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "throttling_failed" });
    expect(harness.state.closed).toBe(1);
  });

  it("un timeout de navegación se clasifica como timeout y cierra el contexto", async () => {
    const timeout = Object.assign(new Error("Timeout 60000ms exceeded"), { name: "TimeoutError" });
    const harness = run({
      navigate: async () => {
        throw timeout;
      },
    });
    expect(await harness.collect()).toMatchObject({
      status: "not_measured_failed",
      failureCode: "navigation_failed",
      errorClass: "timeout",
    });
    expect(harness.state.closed).toBe(1);
  });

  it("cerrar el contexto siempre: también cuando la captura no es válida", async () => {
    const harness = run({ capture: () => ({ raw: null, byteCountsComplete: true }) });
    expect(await harness.collect()).toMatchObject({
      status: "not_measured_failed",
      failureCode: "capture_malformed",
      captureIssue: "capture_not_object",
    });
    expect(harness.state.closed).toBe(1);
  });

  it("un fallo al cerrar el contexto invalida una medición por lo demás correcta", async () => {
    const harness = run({ closeError: new Error("close") });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "context_close_failed" });
  });

  it("una captura sin observador soportado no se publica con valores por defecto", async () => {
    const harness = run({
      capture: () => ({
        raw: { ...VALID_RAW, observedTypes: ["paint", "largest-contentful-paint", "longtask"] },
        byteCountsComplete: true,
      }),
    });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "capture_malformed", captureIssue: "observer_unsupported" });
  });

  it("un recuento de bytes fallido devuelve byte_count_failed", async () => {
    const harness = run({ capture: () => ({ raw: VALID_RAW, byteCountsComplete: false }) });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "byte_count_failed" });
  });

  it("una métrica sin valor impide `measured` y se informa por nombre", async () => {
    const harness = run({ capture: () => ({ raw: { ...VALID_RAW, paints: [] }, byteCountsComplete: true }) });
    const result = await harness.collect();
    expect(result.status).toBe("not_measured_failed");
    if (result.status !== "not_measured_failed") throw new Error("estado inesperado");
    expect(result.failureCode).toBe("incomplete_metrics");
    expect(result.missingMetrics).toEqual(expect.arrayContaining(["fcpMs", "tbtMs"]));
    expect(result.missingMetrics).not.toContain("lcpMs");
  });

  it("una carga que termina a 58,5 s (la más lenta medida) deja sitio a la ventana de 5 s y se mide", async () => {
    const harness = run({
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(1_000);
        clock.now += 58_500;
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "measured" });
  });

  it("el tiempo límite del perfil sin observaciones se trata como fallo y no como cupo (criterio 4)", async () => {
    // Carga que termina a 61 s: quedan 4 s, menos que la ventana de 5 s; sin observaciones no hay parcial.
    const harness = run({
      capture: () => ({ raw: null, byteCountsComplete: true }),
      navigate: async (_sinks, _timeout, clock) => {
        clock.now += 96_000;
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "time_limit" });
    expect(harness.state.closed).toBe(1);
  });

  it("un error de navegación que coincide con el tiempo límite conserva su clase (no se pierde en time_limit)", async () => {
    const timeout = Object.assign(new Error("navegación sin evento load"), { name: "TimeoutError" });
    const harness = run({
      capture: () => ({ raw: null, byteCountsComplete: true }),
      navigate: async (_sinks, _timeout, clock) => {
        clock.now += 100_001;
        throw timeout;
      },
    });
    expect(await harness.collect()).toMatchObject({
      status: "not_measured_failed",
      failureCode: "time_limit",
      errorClass: "timeout",
    });
  });

  it("agotar las peticiones del perfil produce not_measured_budget solo para ese perfil", async () => {
    const harness = run({
      limits: { profileMaxRequests: 2 },
      navigate: async (sinks, _timeout, clock) => {
        for (let index = 0; index < 3; index += 1) sinks.requests.countRequest();
        clock.now += LOAD_AT_MS;
      },
    });
    expect(await harness.collect()).toMatchObject({
      status: "not_measured_budget",
      profile: "mobile",
      dimension: "requests",
      usage: { requests: 2 },
    });
    expect(harness.state.closed).toBe(1);
  });

  it("agotar los bytes del perfil produce not_measured_budget con la dimensión de bytes", async () => {
    const harness = run({
      limits: { profileMaxReceivedBytes: 1_000 },
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(1_000);
        sinks.bytes.recordReceivedBytes(1);
        clock.now += LOAD_AT_MS;
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_budget", dimension: "receivedBytes", usage: { receivedBytes: 1_000 } });
  });

  it("agotar el agregado de la etapa produce not_measured_budget con la dimensión de la etapa", async () => {
    const harness = run({
      limits: { stageMaxRequests: 1 },
      navigate: async (sinks, _timeout, clock) => {
        sinks.requests.countRequest();
        sinks.requests.countRequest();
        clock.now += LOAD_AT_MS;
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_budget", dimension: "stage_requests" });
  });

  it("si la navegación falla después de agotar el cupo, prevalece el presupuesto", async () => {
    const harness = run({
      limits: { profileMaxRequests: 1 },
      navigate: async (sinks) => {
        sinks.requests.countRequest();
        sinks.requests.countRequest();
        throw new Error("net::ERR_FAILED");
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_budget", dimension: "requests" });
  });

  it("el usage informado nunca supera el cupo", async () => {
    const harness = run({
      limits: { profileMaxReceivedBytes: 1_000 },
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(900);
        sinks.bytes.recordReceivedBytes(200);
        clock.now += LOAD_AT_MS;
      },
    });
    const result = await harness.collect();
    expect(result.usage.receivedBytes).toBeLessThanOrEqual(1_000);
  });
});
