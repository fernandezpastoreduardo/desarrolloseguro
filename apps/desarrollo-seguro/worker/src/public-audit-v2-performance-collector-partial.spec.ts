import { afterEach, describe, expect, it, vi } from "vitest";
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
 * Corte por tiempo: lo observado hasta el corte se devuelve como `measured_partial`. Dobles de sesión y de reloj.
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
  capture?: (sinks: PerformanceProfileSessionOptions) => PerformanceCaptureReading | Promise<PerformanceCaptureReading>;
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
    readCapture: async () => (script.capture ? script.capture(sinksOf(state)) : { raw: VALID_RAW, byteCountsComplete: true }),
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

const timeoutError = () => Object.assign(new Error("sin evento load"), { name: "TimeoutError" });

/** Página a medio cargar: sin `load`, con candidatos posteriores a los 5 s. */
const LOADING_RAW = {
  ...VALID_RAW,
  largestContentfulPaints: [{ startTime: 500 }, { startTime: 39_200 }],
  navigations: [{ startTime: 0, responseStart: 40, loadEventEnd: 0 }],
};
const reading = (raw: unknown) => () => ({ raw, byteCountsComplete: true });

/** La navegación agota el tiempo del perfil, como `page.goto` con el tiempo restante. */
const navigationCut: NonNullable<Script["navigate"]> = async (sinks, timeoutMs, clock) => {
  sinks.bytes.recordReceivedBytes(1_000);
  clock.now += timeoutMs;
  throw timeoutError();
};

describe("corte por tiempo con observaciones (medición parcial)", () => {
  afterEach(() => vi.useRealTimers());

  it("corte antes de load: devuelve FCP, TTFB y las cotas observadas, sin recortar a los 5 s", async () => {
    const harness = run({ navigate: navigationCut, capture: reading(LOADING_RAW) });
    expect(await harness.collect()).toMatchObject({
      status: "measured_partial",
      profile: "mobile",
      errorClass: "timeout",
      metrics: { fcpMs: 300, lcpMs: 39_200, tbtMs: 70, cls: 0.05, ttfbMs: 40, transferBytes: 1_000 },
    });
    expect(harness.state.closed).toBe(1);
  });

  it("una petición que termina después del corte no cuenta ni cierra el contexto", async () => {
    let admitted: boolean | undefined;
    const harness = run({
      navigate: navigationCut,
      capture: (sinks) => {
        admitted = sinks.bytes.recordReceivedBytes(5_000);
        return { raw: LOADING_RAW, byteCountsComplete: true };
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "measured_partial", metrics: { transferBytes: 1_000 } });
    expect(admitted).toBe(true);
  });

  it("load sin sitio para la ventana: espera lo que queda y devuelve parcial", async () => {
    const harness = run({
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(1_000);
        clock.now += 96_000;
      },
    });
    expect(await harness.collect()).toMatchObject({ status: "measured_partial", errorClass: null, metrics: { lcpMs: 500 } });
    expect(harness.clock.now).toBe(100_000);
  });

  it("tiempo superado al terminar la captura: lo leído se publica como parcial", async () => {
    const clockRef: { advance: () => void } = { advance: () => undefined };
    const harness = run({
      navigate: async (sinks, _timeout, clock) => {
        sinks.bytes.recordReceivedBytes(1_000);
        clock.now += 100_000;
      },
      capture: () => {
        clockRef.advance();
        return { raw: VALID_RAW, byteCountsComplete: true };
      },
    });
    clockRef.advance = () => {
      harness.clock.now += 1;
    };
    expect(await harness.collect()).toMatchObject({ status: "measured_partial" });
  });

  it.each([
    ["sin FCP", { ...LOADING_RAW, paints: [] }],
    ["sin LCP", { ...LOADING_RAW, largestContentfulPaints: [] }],
    ["sin CLS legible", { ...LOADING_RAW, layoutShifts: [{ startTime: 1, value: -1, hadRecentInput: false }] }],
    ["sin captura", null],
  ])("%s no inventa nada: queda time_limit", async (_name, raw) => {
    const harness = run({ navigate: navigationCut, capture: reading(raw) });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_failed", failureCode: "time_limit", errorClass: "timeout" });
  });

  it("un recuento de bytes fallido deja el peso sin dato", async () => {
    const harness = run({ navigate: navigationCut, capture: () => ({ raw: LOADING_RAW, byteCountsComplete: false }) });
    expect(await harness.collect()).toMatchObject({ status: "measured_partial", metrics: { transferBytes: null } });
  });

  it("si la página no responde a la lectura, se abandona con límite y queda time_limit", async () => {
    vi.useFakeTimers();
    const harness = run({ navigate: navigationCut, capture: () => new Promise<PerformanceCaptureReading>(() => undefined) });
    const pending = harness.collect();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toMatchObject({ status: "not_measured_failed", failureCode: "time_limit" });
    expect(harness.state.closed).toBe(1);
  });

  it("un cupo de bytes agotado antes del corte sigue siendo not_measured_budget", async () => {
    const harness = run({ limits: { profileMaxReceivedBytes: 500 }, navigate: navigationCut, capture: reading(LOADING_RAW) });
    expect(await harness.collect()).toMatchObject({ status: "not_measured_budget", dimension: "receivedBytes" });
  });
});
