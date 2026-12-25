import { parseHttpTarget } from "./public-audit-v2-browser-urls.js";
import type { PublicAuditV2PerformanceProfileBudget } from "./public-audit-v2-performance-budget-profile.js";
import type {
  PerformanceBudgetDimension,
  PerformanceProfileUsage,
} from "./public-audit-v2-performance-budget-types.js";
import { mapPerformanceCapture, type PerformanceCaptureIssue } from "./public-audit-v2-performance-collector-capture.js";
import {
  partialPerformanceValues,
  PERFORMANCE_CUT_TOLERANCE_MS,
  readCaptureWithin,
} from "./public-audit-v2-performance-collector-partial.js";
import type { PerformanceCollectorProfileSettings } from "./public-audit-v2-performance-collector-profiles.js";
import type {
  PerformanceByteSink,
  PerformanceCaptureReading,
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
 * Resultado tipado: `measured`, `measured_partial` (corte por tiempo con FCP, LCP y CLS ya observados),
 * `not_measured_budget` (cupo de peticiones o bytes) o `not_measured_failed` (fallo, tiempo límite o métrica incompleta). Un valor de la página nunca se sustituye por uno por defecto.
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

/** Marca el corte por tiempo: a partir de él las peticiones terminadas ya no cuentan. */
type Cut = { done: boolean };

export async function collectPublicAuditV2PerformanceProfile(
  options: PublicAuditV2PerformanceCollectorOptions,
): Promise<Outcome> {
  const target = parseHttpTarget(options.targetUrl);
  if (target === null) return failure(options, "invalid_target", {});

  const { budget } = options;
  const finishedRequests: PublicAuditV2FinishedRequestInput[] = [];
  const requests: PerformanceRequestSink = { countRequest: () => budget.recordRequest() };
  const cut: Cut = { done: false };
  const bytes: PerformanceByteSink = {
    recordReceivedBytes: (amount) => {
      // Tras un corte por tiempo ya no se cuenta, pero tampoco se cierra el contexto: falta leer lo observado.
      if (cut.done) return true;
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
    outcome = await measure(options, session, target.href, finishedRequests, cut);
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
  cut: Cut,
): Promise<Outcome> {
  const { budget, now } = options;
  const early = currentVerdict(options);
  if (early !== null) return verdictOutcome(options, early);

  const throttled = await attempt(() => session.applyThrottling());
  if (!throttled.ok) return stepFailed(options, "throttling_failed", throttled);

  const remainingForLoad = budget.remainingTimeMs(now());
  if (remainingForLoad <= 0) return failure(options, "time_limit", {});
  const navigated = await attempt(() => session.navigate(targetHref, remainingForLoad));
  if (!navigated.ok) {
    if (!cutByTime(options, navigated.errorClass)) return stepFailed(options, "navigation_failed", navigated);
    return partialOrTimeLimit(options, session, cut, finishedRequests, navigated.errorClass);
  }
  const afterLoad = currentVerdict(options);
  if (afterLoad !== null) {
    if (afterLoad.kind !== "time") return verdictOutcome(options, afterLoad);
    return partialOrTimeLimit(options, session, cut, finishedRequests);
  }

  // Ventana de P3: 5 s tras `load`. Si el perfil no tiene tiempo para toda la ventana, no se mide a medias.
  const remainingForWindow = budget.remainingTimeMs(now());
  if (remainingForWindow < PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS) {
    const rest = await attempt(() => session.waitMs(remainingForWindow));
    if (!rest.ok) return stepFailed(options, "capture_failed", rest);
    const atCut = currentVerdict(options);
    if (atCut !== null && atCut.kind !== "time") return verdictOutcome(options, atCut);
    return partialOrTimeLimit(options, session, cut, finishedRequests);
  }
  const waited = await attempt(() => session.waitMs(PUBLIC_AUDIT_V2_PERFORMANCE_OBSERVATION_TAIL_MS));
  if (!waited.ok) return stepFailed(options, "capture_failed", waited);

  const read = await attempt(() => session.readCapture());
  if (!read.ok) return stepFailed(options, "capture_failed", read);
  const afterCapture = currentVerdict(options);
  if (afterCapture !== null) {
    if (afterCapture.kind !== "time") return verdictOutcome(options, afterCapture);
    return partialFrom(options, read.value, finishedRequests) ?? verdictOutcome(options, afterCapture);
  }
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
 * La navegación recibe como límite el tiempo restante del perfil, así que su `timeout` al final de ese tiempo es el
 * corte del perfil. Un cupo de peticiones o bytes ya agotado prevalece.
 */
function cutByTime(options: PublicAuditV2PerformanceCollectorOptions, errorClass: PerformanceErrorClass): boolean {
  const verdict = currentVerdict(options);
  if (errorClass !== "timeout") return false;
  if (verdict !== null) return verdict.kind === "time";
  return options.budget.remainingTimeMs(options.now()) <= PERFORMANCE_CUT_TOLERANCE_MS;
}

/** Tras el corte lee lo observado, con límite. Si no basta o la página no responde, queda `time_limit`. */
async function partialOrTimeLimit(
  options: PublicAuditV2PerformanceCollectorOptions,
  session: PerformanceProfileSession,
  cut: Cut,
  finishedRequests: readonly PublicAuditV2FinishedRequestInput[],
  errorClass?: PerformanceErrorClass,
): Promise<Outcome> {
  cut.done = true;
  const read = await attempt(() => readCaptureWithin(() => session.readCapture()));
  const partial = read.ok ? partialFrom(options, read.value, finishedRequests, errorClass) : null;
  return partial ?? verdictOutcome(options, { kind: "time" }, errorClass);
}

function partialFrom(
  options: PublicAuditV2PerformanceCollectorOptions,
  reading: PerformanceCaptureReading,
  finishedRequests: readonly PublicAuditV2FinishedRequestInput[],
  errorClass?: PerformanceErrorClass,
): Outcome | null {
  const metrics = partialPerformanceValues(reading, finishedRequests);
  if (metrics === null) return null;
  return {
    status: "measured_partial",
    profile: options.settings.profile,
    throttling: options.settings.throttlingLabel,
    usage: options.budget.usage(),
    metrics,
    errorClass: errorClass ?? null,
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
    return { ok: false, errorClass: classifyPerformanceError(error) };
  }
}

export function classifyPerformanceError(error: unknown): PerformanceErrorClass {
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "timeout";
    if (error.name === "TargetClosedError") return "target_closed";
  }
  return "other";
}
