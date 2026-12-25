import { parseHttpTarget } from "./public-audit-v2-browser-urls.js";
import type { PublicAuditV2PerformanceProfileBudget } from "./public-audit-v2-performance-budget-profile.js";
import type {
  PerformanceBudgetDimension,
  PerformanceProfileUsage,
} from "./public-audit-v2-performance-budget-types.js";
import { mapPerformanceCapture, type PerformanceCaptureIssue } from "./public-audit-v2-performance-collector-capture.js";
import type { PerformanceCollectorProfileSettings } from "./public-audit-v2-performance-collector-profiles.js";
import type {
  PerformanceByteSink,
  PerformanceProfileSession,
  PerformanceRequestSink,
  PerformanceSessionPort,
} from "./public-audit-v2-performance-collector-session.js";
import type {
  PerformanceCollectorFailureCode,
  PerformanceErrorClass,
  PerformanceMetricKey,
  PublicAuditV2PerformanceProfileResult,
} from "./public-audit-v2-performance-collector-types.js";
import { computePublicAuditV2PerformanceMetrics } from "./public-audit-v2-performance-metrics-aggregate.js";
import type { PublicAuditV2FinishedRequestInput } from "./public-audit-v2-performance-metrics-types.js";
import { PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS } from "./public-audit-v2-performance-metrics-window.js";

/**
 * Colector de UNA medición de UN perfil (tarea 6 de agentic-guidelines/desarrollo-seguro/public-audit-v2-performance-lab.md).
 *
 * Flujo: abre un contexto limpio, aplica la limitación, navega hasta `load`, espera la ventana de P3 (5 s), lee las
 * entradas, calcula las métricas puras y cierra el contexto siempre (`finally`). No interactúa con la página, no
 * pulsa controles y no envía nada fuera del navegador.
 *
 * Resultado tipado: `measured`, `not_measured_budget` (cupo de peticiones o bytes) o `not_measured_failed` (fallo,
 * tiempo límite o métrica incompleta). Un valor de la página nunca se sustituye por uno por defecto.
 * Excepción deliberada: un reloj inyectado que retrocede lanza `PublicAuditV2PerformanceBudgetInputError`, porque es
 * un error de programación y no un dato de la página.
 */

export type PublicAuditV2PerformanceCollectorOptions = {
  readonly settings: PerformanceCollectorProfileSettings;
  readonly targetUrl: string;
  readonly sessions: PerformanceSessionPort;
  /** Presupuesto del perfil, abierto por la etapa en su instante de inicio (mismo reloj que `now`). */
  readonly budget: PublicAuditV2PerformanceProfileBudget;
  /** Reloj inyectado, en ms. */
  readonly now: () => number;
};

type Attempt<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly errorClass: PerformanceErrorClass };

type Verdict = { readonly kind: "time" } | { readonly kind: "budget"; readonly dimension: Exclude<PerformanceBudgetDimension, "time"> };

type Outcome = PublicAuditV2PerformanceProfileResult;

export async function collectPublicAuditV2PerformanceProfile(
  options: PublicAuditV2PerformanceCollectorOptions,
): Promise<Outcome> {
  const target = parseHttpTarget(options.targetUrl);
  if (target === null) return failure(options, "invalid_target", {});

  const { budget } = options;
  const finishedRequests: PublicAuditV2FinishedRequestInput[] = [];
  const requests: PerformanceRequestSink = { countRequest: () => budget.recordRequest() };
  const bytes: PerformanceByteSink = {
    recordReceivedBytes: (amount) => {
      const admitted = budget.recordReceivedBytes(amount);
      if (admitted) finishedRequests.push({ receivedBytes: amount });
      return admitted;
    },
  };

  const opened = await attempt(() =>
    options.sessions.openProfileSession({ settings: options.settings, targetHostname: target.hostname, requests, bytes }));
  if (!opened.ok) return failure(options, "session_open_failed", { errorClass: opened.errorClass });

  const session = opened.value;
  let outcome: Outcome;
  let closed: Attempt<void>;
  try {
    outcome = await measure(options, session, target.href, finishedRequests);
  } finally {
    closed = await attempt(() => session.close());
  }
  // Un cierre fallido invalida la medición: el contexto no puede darse por cerrado y no se publica el resultado.
  if (!closed.ok) return failure(options, "context_close_failed", { errorClass: closed.errorClass });
  return outcome;
}

async function measure(
  options: PublicAuditV2PerformanceCollectorOptions,
  session: PerformanceProfileSession,
  targetHref: string,
  finishedRequests: PublicAuditV2FinishedRequestInput[],
): Promise<Outcome> {
  const { budget, now } = options;
  const early = currentVerdict(options);
  if (early !== null) return verdictOutcome(options, early);

  const throttled = await attempt(() => session.applyThrottling());
  if (!throttled.ok) return stepFailed(options, "throttling_failed", throttled);

  const remainingForLoad = budget.remainingTimeMs(now());
  if (remainingForLoad <= 0) return failure(options, "time_limit", {});
  const navigated = await attempt(() => session.navigate(targetHref, remainingForLoad));
  if (!navigated.ok) return stepFailed(options, "navigation_failed", navigated);
  const afterLoad = currentVerdict(options);
  if (afterLoad !== null) return verdictOutcome(options, afterLoad);

  // Ventana de P3: 5 s tras `load`. Si el perfil no tiene tiempo para toda la ventana, no se mide a medias.
  if (budget.remainingTimeMs(now()) < PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS) return failure(options, "time_limit", {});
  const waited = await attempt(() => session.waitMs(PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS));
  if (!waited.ok) return stepFailed(options, "capture_failed", waited);

  const read = await attempt(() => session.readCapture());
  if (!read.ok) return stepFailed(options, "capture_failed", read);
  const afterCapture = currentVerdict(options);
  if (afterCapture !== null) return verdictOutcome(options, afterCapture);
  if (!read.value.byteCountsComplete) return failure(options, "byte_count_failed", {});

  const mapped = mapPerformanceCapture(read.value.raw);
  if (!mapped.ok) return failure(options, "capture_malformed", { captureIssue: mapped.issue });

  const metrics = computePublicAuditV2PerformanceMetrics({ ...mapped.input, finishedRequests });
  const { fcpMs, lcpMs, tbtMs, cls, ttfbMs, transferBytes } = metrics;
  if (fcpMs === null || lcpMs === null || tbtMs === null || cls === null || ttfbMs === null || transferBytes === null) {
    const missingMetrics = (Object.keys(metrics) as PerformanceMetricKey[]).filter((key) => metrics[key] === null);
    return failure(options, "incomplete_metrics", { missingMetrics });
  }
  return {
    status: "measured",
    profile: options.settings.profile,
    throttling: options.settings.throttlingLabel,
    usage: budget.usage(),
    metrics: { fcpMs, lcpMs, tbtMs, cls, ttfbMs, transferBytes },
  };
}

/**
 * Comprueba el presupuesto con el instante actual. Un fallo de sesión se atribuye al presupuesto si el cupo ya se
 * agotó (por ejemplo, las peticiones bloqueadas que provocan el error), y solo si no, a su propio código.
 */
function currentVerdict(options: PublicAuditV2PerformanceCollectorOptions): Verdict | null {
  const { budget, now } = options;
  budget.observeTime(now());
  if (!budget.exceeded) return null;
  const dimension = budget.exceededDimension;
  if (dimension === "time") return { kind: "time" };
  if (dimension === null) return null;
  return { kind: "budget", dimension };
}

/**
 * Resultado de un veredicto del presupuesto. Si el tiempo límite coincide con un error de un paso (`stepErrorClass`),
 * se conserva su clase: sin ella, un tiempo agotado en la navegación y un error de protocolo darían el mismo resultado.
 */
function verdictOutcome(
  options: PublicAuditV2PerformanceCollectorOptions,
  verdict: Verdict,
  stepErrorClass?: PerformanceErrorClass,
): Outcome {
  if (verdict.kind === "time") {
    return failure(options, "time_limit", stepErrorClass === undefined ? {} : { errorClass: stepErrorClass });
  }
  return {
    status: "not_measured_budget",
    profile: options.settings.profile,
    throttling: options.settings.throttlingLabel,
    usage: options.budget.usage(),
    dimension: verdict.dimension,
  };
}

function stepFailed(
  options: PublicAuditV2PerformanceCollectorOptions,
  code: PerformanceCollectorFailureCode,
  failed: { readonly errorClass: PerformanceErrorClass },
): Outcome {
  const verdict = currentVerdict(options);
  if (verdict !== null) return verdictOutcome(options, verdict, failed.errorClass);
  return failure(options, code, { errorClass: failed.errorClass });
}

type FailureDetail = {
  readonly errorClass?: PerformanceErrorClass;
  readonly captureIssue?: PerformanceCaptureIssue;
  readonly missingMetrics?: readonly PerformanceMetricKey[];
};

function failure(
  options: PublicAuditV2PerformanceCollectorOptions,
  failureCode: PerformanceCollectorFailureCode,
  detail: FailureDetail,
): Outcome {
  return {
    status: "not_measured_failed",
    profile: options.settings.profile,
    throttling: options.settings.throttlingLabel,
    usage: usageOf(options),
    failureCode,
    errorClass: detail.errorClass ?? null,
    captureIssue: detail.captureIssue ?? null,
    missingMetrics: detail.missingMetrics ?? [],
  };
}

function usageOf(options: PublicAuditV2PerformanceCollectorOptions): PerformanceProfileUsage {
  return options.budget.usage();
}

/** Ejecuta una operación del navegador y convierte cualquier error en un resultado cerrado (sin mensaje ni URL). */
async function attempt<T>(run: () => Promise<T>): Promise<Attempt<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return { ok: false, errorClass: classifyError(error) };
  }
}

function classifyError(error: unknown): PerformanceErrorClass {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "timeout";
    if (error.name === "TargetClosedError") return "target_closed";
  }
  return "other";
}
