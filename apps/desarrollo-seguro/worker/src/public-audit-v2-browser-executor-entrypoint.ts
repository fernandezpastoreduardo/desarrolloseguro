import { resolve } from "node:path";
import { chromiumFailureCodeOf } from "./public-audit-v2-chromium-error-code.js";
import { fileURLToPath } from "node:url";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import {
  MAX_OBSERVATION_RECEIVED_BYTES,
  MAX_OBSERVATION_REQUESTS,
  type PublicAuditV2BrowserObservation,
} from "./public-audit-v2-browser-observation-types.js";
import {
  observePublicAuditV2BeforeChoice,
  type ObservePublicAuditV2BeforeChoiceOptions,
  type PublicAuditV2AfterObserve,
  type PublicAuditV2BrowserObservationDiagnostic,
} from "./public-audit-v2-browser-observation.js";
import { resolvePublicAuditV2ConsentNoticeEnabled } from "./public-audit-v2-browser-config.js";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";
import { runPublicAuditV2PerformanceRun } from "./public-audit-v2-performance-run.js";
import { runPublicAuditV2AccessibilityRun } from "./public-audit-v2-accessibility-run.js";
import { ACCESSIBILITY_STAGE_BUDGET, ACCESSIBILITY_STAGE_TIMEOUT_MS } from "./public-audit-v2-accessibility-budget.js";
import {
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
} from "./public-audit-v2-performance-budget-limits.js";
import { createDefaultPublicAuditTrackerCatalogV2, type PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import {
  PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES,
  PublicAuditV2BrowserContractError,
  parsePublicAuditV2BrowserRunInputText,
  serializePublicAuditV2BrowserRunFailure,
  serializePublicAuditV2BrowserRunOutput,
  serializePublicAuditV2AccessibilityRunOutput,
  serializePublicAuditV2PerformanceRunOutput,
  type PublicAuditV2BrowserRunFailureCode,
  type PublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import {
  serializePublicAuditV2BrowserProgressLine,
  type PublicAuditV2BrowserPhaseEvent,
} from "./public-audit-v2-browser-progress-line.js";
import type { PublicAuditAccessibilityMeasurementV1, PublicAuditPerformanceMeasurementV1 } from "@desarrolloseguro/core";

/** Códigos de salida del entrypoint. Todo fallo también emite su línea de fallo en stdout. */
export const PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES = {
  success: 0,
  runtimeFailed: 1,
  inputInvalid: 2,
  configInvalid: 3,
} as const;

export type PublicAuditV2BrowserExecutorDependencies = {
  /** Devuelve la primera línea de entrada, o el contenido acotado si no llega ningún salto de línea. */
  readInput(): Promise<string>;
  /** Escribe una línea completa (salida o fallo) en el canal de respuesta. */
  writeLine(line: string): void;
  /**
   * Escribe una línea de progreso (E-2) antes de la respuesta final, en el mismo canal. Ausente = no se emite progreso.
   * Solo con él la observación informa de sus fases mientras ocurre.
   */
  writeProgressLine?(line: string): void;
  /** Proxy fijado por el coordinador en `DS_PRIVACY_PROXY_URL`. Nunca lo envía el worker. */
  proxyUrl: string | undefined;
  observe(options: ObservePublicAuditV2BeforeChoiceOptions): Promise<PublicAuditV2BrowserObservation>;
  /**
   * Punto de cableado del paso posterior al rechazo. Solo se usa si la entrada pide `afterReject`. Si la entrada lo pide
   * y no hay fábrica, el ejecutor falla cerrado con `after_reject_unsupported` en lugar de omitir el bloque en silencio.
   */
  createAfterObserve?: (input: PublicAuditV2BrowserRunInput) => PublicAuditV2AfterObserve;
  /**
   * Catálogo para la medición sin cookies (C2a). Solo se usa si la entrada la pide; si falta, se crea el catálogo
   * por defecto. El ejecutor no decide la bandera: la frontera del coordinador ya la comprobó.
   */
  catalog?: PublicAuditTrackerCatalogV2;
  /**
   * Etapa de rendimiento (ejecución aparte, entrada `performance`). Devuelve siempre dos filas; sus fallos ya son
   * `not_measured_failed`. Inyectable para pruebas; en producción, `runPublicAuditV2PerformanceRun`.
   */
  measurePerformance(options: { targetUrl: string; proxyUrl: string }): Promise<PublicAuditPerformanceMeasurementV1[]>;
  /**
   * Etapa de accesibilidad (entrada `accessibility`, ACC1). Devuelve una fila por perfil; sus fallos ya son
   * `not_measured_failed`. Ausente con una entrada `accessibility` = fallo cerrado `runtime_failed`, nunca una salida vacía.
   * En producción, `runPublicAuditV2AccessibilityRun`.
   */
  measureAccessibility?(options: { targetUrl: string; proxyUrl: string; stageTimeoutMs: number }): Promise<PublicAuditAccessibilityMeasurementV1[]>;

  /** Espera del único reintento por 429/503. Inyectable para pruebas; por defecto, un temporizador. */
  sleep?: (ms: number) => Promise<void>;
};

/**
 * Ejecuta una observación V2 de entrada única: valida la entrada, comprueba la configuración y
 * escribe exactamente una línea (salida válida o fallo con códigos cerrados). Devuelve el código de salida.
 */
export async function runPublicAuditV2BrowserExecutor(deps: PublicAuditV2BrowserExecutorDependencies): Promise<number> {
  let text: string;
  try {
    text = await deps.readInput();
  } catch {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  let input: PublicAuditV2BrowserRunInput;
  try {
    input = parsePublicAuditV2BrowserRunInputText(text);
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.inputInvalid);
  }

  if (deps.proxyUrl === undefined || deps.proxyUrl === "") {
    return fail(deps, ["proxy_missing"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  if (parseObservationProxyUrl(deps.proxyUrl) === null) {
    return fail(deps, ["proxy_invalid"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  // Ejecución de rendimiento: independiente de la observación, con su propio presupuesto y sin consentimiento.
  if (input.performance === true) {
    return runPerformance(deps, input, deps.proxyUrl);
  }
  // Medición de accesibilidad: ejecución aparte, con su propio presupuesto y sin observación ni consentimiento.
  if (input.accessibility === true) {
    return runAccessibility(deps, input, deps.proxyUrl);
  }
  // La observación solo acepta el tiempo como presupuesto variable; las peticiones y los bytes usan
  // los máximos de V1. Un presupuesto menor no se aplicaría, así que se rechaza en lugar de ignorarse.
  if (input.budget.maxRequests !== MAX_OBSERVATION_REQUESTS || input.budget.maxReceivedBytes !== MAX_OBSERVATION_RECEIVED_BYTES) {
    return fail(deps, ["budget_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }

  let afterObserve: PublicAuditV2AfterObserve | undefined;
  if (input.afterReject === true) {
    afterObserve = deps.createAfterObserve?.(input);
    if (afterObserve === undefined) {
      return fail(deps, ["after_reject_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
    }
  }

  // La medición sin cookies no tiene fábrica de paso posterior: se pide por la entrada y usa el catálogo del ejecutor.
  const cookieless = input.cookieless === true
    ? { catalog: deps.catalog ?? createDefaultPublicAuditTrackerCatalogV2() }
    : undefined;

  // El diagnóstico interno de observe no se publica: viaja con la observación fallida como causa cerrada, y el
  // worker lo añade a su diagnóstico interno junto al código de fallo.
  const proxyUrl = deps.proxyUrl;
  let diagnostics: PublicAuditV2BrowserObservationDiagnostic[] = [];
  let observation: PublicAuditV2BrowserObservation;
  const writePhase = phaseWriterOf(deps, input.requestId);
  try {
    const observeOnce = (afterObserveForRun: PublicAuditV2AfterObserve | undefined) => {
      diagnostics = [];
      const runDiagnostics = diagnostics;
      return deps.observe({
        targetUrl: input.targetUrl,
        proxyUrl,
        timeoutMs: input.budget.timeoutMs,
        signal: new AbortController().signal,
        onDiagnostic: (diagnostic) => runDiagnostics.push(diagnostic),
        ...(writePhase === undefined ? {} : { onPhase: writePhase }),
        afterObserve: afterObserveForRun,
        ...(cookieless === undefined ? {} : { cookieless }),
        legitimateInterestOptions: input.legitimateInterestOptions === true,
        consentStage: input.consentStage === true,
        consentNotice: resolvePublicAuditV2ConsentNoticeEnabled(process.env),
        visualEvidence: input.visualEvidence === true,
        transparency: input.transparency === true,
      });
    };
    observation = await observeOnce(afterObserve);
    // Un 429/503 es el sitio pidiendo que esperemos, y un tercero colgado puede ser pasajero: un único reintento, en carga
    // limpia, antes de rendirse. Si se repite, la segunda observación lo dice.
    const wait = retryDelayMs(diagnostics);
    if (wait !== null && observation.status !== "failed") {
      await (deps.sleep ?? defaultSleep)(wait);
      observation = await observeOnce(input.afterReject === true ? deps.createAfterObserve?.(input) : undefined);
    }
  } catch (error) {
    // Un error de Chromium se reporta con su código cerrado (sección 22.5 de la spec); el resto sigue como fallo de ejecución.
    return fail(deps, [chromiumFailureCodeOf(error) ?? "runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  observation = withNavigationCause(observation, diagnostics);

  let line: string;
  try {
    line = serializePublicAuditV2BrowserRunOutput(
      { protocolVersion: 1, requestId: input.requestId, observation },
      {
        requestId: input.requestId,
        targetUrl: input.targetUrl,
        afterReject: input.afterReject === true,
        cookieless: input.cookieless === true,
        legitimateInterestOptions: input.legitimateInterestOptions === true,
        consentStage: input.consentStage === true,
        visualEvidence: input.visualEvidence === true,
        transparency: input.transparency === true,
      },
    );
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  deps.writeLine(line);
  return PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success;
}

/**
 * Escritor de las líneas de progreso de una ejecución. Cada fase se escribe una sola vez: el reintento en carga limpia
 * recorre las mismas fases y el worker rechaza una secuencia repetida (perdería la observación entera).
 */
function phaseWriterOf(
  deps: PublicAuditV2BrowserExecutorDependencies,
  requestId: string,
): ((event: PublicAuditV2BrowserPhaseEvent) => void) | undefined {
  const write = deps.writeProgressLine;
  if (write === undefined) return undefined;
  const written = new Set<string>();
  return (event) => {
    const line = serializePublicAuditV2BrowserProgressLine(requestId, event);
    if (written.has(line)) return;
    written.add(line);
    write(line);
  };
}

/**
 * Ejecuta la etapa de rendimiento y escribe sus dos filas. El presupuesto de la ejecución debe ser el de la etapa (P6):
 * el proxy de egreso de esta ejecución solo cuenta sus bytes. Un fallo de la etapa ya llega como filas `not_measured_failed`.
 */
async function runPerformance(
  deps: PublicAuditV2BrowserExecutorDependencies,
  input: PublicAuditV2BrowserRunInput,
  proxyUrl: string,
): Promise<number> {
  if (input.budget.maxRequests !== PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS ||
      input.budget.maxReceivedBytes !== PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES) {
    return fail(deps, ["budget_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  let rows: PublicAuditPerformanceMeasurementV1[];
  try {
    rows = await deps.measurePerformance({ targetUrl: input.targetUrl, proxyUrl });
  } catch {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  let line: string;
  try {
    line = serializePublicAuditV2PerformanceRunOutput(
      { protocolVersion: 1, requestId: input.requestId, performanceMeasurements: rows },
      { requestId: input.requestId },
    );
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  deps.writeLine(line);
  return PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success;
}

/**
 * Ejecuta la medición de accesibilidad y escribe sus dos filas. El presupuesto debe ser el de la etapa: bytes y peticiones
 * iguales, y tiempo no mayor que el de la etapa. Un fallo de la etapa llega como filas `not_measured_failed`.
 */
async function runAccessibility(
  deps: PublicAuditV2BrowserExecutorDependencies,
  input: PublicAuditV2BrowserRunInput,
  proxyUrl: string,
): Promise<number> {
  if (input.budget.maxRequests !== ACCESSIBILITY_STAGE_BUDGET.maxRequests ||
      input.budget.maxReceivedBytes !== ACCESSIBILITY_STAGE_BUDGET.maxReceivedBytes ||
      input.budget.timeoutMs > ACCESSIBILITY_STAGE_TIMEOUT_MS) {
    return fail(deps, ["budget_unsupported"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.configInvalid);
  }
  if (deps.measureAccessibility === undefined) {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  let rows: PublicAuditAccessibilityMeasurementV1[];
  try {
    rows = await deps.measureAccessibility({ targetUrl: input.targetUrl, proxyUrl, stageTimeoutMs: input.budget.timeoutMs });
  } catch {
    return fail(deps, ["runtime_failed"], PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  let line: string;
  try {
    line = serializePublicAuditV2AccessibilityRunOutput(
      { protocolVersion: 1, requestId: input.requestId, accessibilityMeasurements: rows },
      { requestId: input.requestId },
    );
  } catch (error) {
    return fail(deps, codesOf(error), PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed);
  }
  deps.writeLine(line);
  return PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success;
}

/** Espera máxima antes del único reintento por 429/503 y la que se usa si el sitio no indica `Retry-After`. */
export const PUBLIC_AUDIT_V2_LOAD_RETRY_MAX_WAIT_MS = 20_000;
export const PUBLIC_AUDIT_V2_LOAD_RETRY_DEFAULT_WAIT_MS = 15_000;
/** Espera antes del único reintento cuando un tercero quedó colgado: carga limpia, sin pedir nada al sitio. */
export const PUBLIC_AUDIT_V2_LOAD_RETRY_HUNG_WAIT_MS = 1_000;

/** `null` si la carga no pide reintento; si no, la espera acotada. Solo 429/503 con la red en reposo, o un tercero colgado. */
export function retryDelayMs(diagnostics: readonly PublicAuditV2BrowserObservationDiagnostic[]): number | null {
  const detail = diagnostics.find((item) => item.pageLoad === "incomplete")?.loadDetail;
  if (detail?.hungThirdParty === true) return PUBLIC_AUDIT_V2_LOAD_RETRY_HUNG_WAIT_MS;
  if (detail === undefined || (detail.statusCode !== 429 && detail.statusCode !== 503)) return null;
  if (detail.retryAfterSeconds === undefined) return PUBLIC_AUDIT_V2_LOAD_RETRY_DEFAULT_WAIT_MS;
  return Math.min(detail.retryAfterSeconds * 1000, PUBLIC_AUDIT_V2_LOAD_RETRY_MAX_WAIT_MS);
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Adjunta la causa interna de navegación a un fallo `failed`; el resto de observaciones no cambian. */
function withNavigationCause(
  observation: PublicAuditV2BrowserObservation,
  diagnostics: readonly PublicAuditV2BrowserObservationDiagnostic[],
): PublicAuditV2BrowserObservation {
  const causeCode = diagnostics.find((diagnostic) => diagnostic.causeCode !== null)?.causeCode ?? null;
  if (observation.status !== "failed" || causeCode === null) return observation;
  return { ...observation, navigationCauseCode: causeCode };
}

function fail(
  deps: PublicAuditV2BrowserExecutorDependencies,
  codes: readonly PublicAuditV2BrowserRunFailureCode[],
  exitCode: number,
): number {
  deps.writeLine(serializePublicAuditV2BrowserRunFailure(codes));
  return exitCode;
}

/** Traduce un error a códigos cerrados. Cualquier error no previsto se reporta como fallo de ejecución. */
function codesOf(error: unknown): PublicAuditV2BrowserRunFailureCode[] {
  if (error instanceof PublicAuditV2BrowserContractError && error.issues.length > 0) return [...error.issues];
  return ["runtime_failed"];
}

/** Lee hasta el primer salto de línea sin acumular más que el máximo de entrada más un fragmento. */
async function readFirstLine(stream: AsyncIterable<unknown>): Promise<string> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
    chunks.push(buffer);
    bytes += buffer.byteLength;
    const text = Buffer.concat(chunks).toString("utf8");
    const newline = text.indexOf("\n");
    if (newline >= 0) return text.slice(0, newline);
    if (bytes > PUBLIC_AUDIT_V2_BROWSER_RUN_INPUT_MAX_BYTES) return text;
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(): Promise<number> {
  return runPublicAuditV2BrowserExecutor({
    readInput: () => readFirstLine(process.stdin),
    writeLine: (line) => {
      process.stdout.write(line);
    },
    writeProgressLine: (line) => {
      process.stdout.write(line);
    },
    proxyUrl: process.env.DS_PRIVACY_PROXY_URL,
    observe: observePublicAuditV2BeforeChoice,
    createAfterObserve: () => createPublicAuditV2RejectAfterObserve(),
    measurePerformance: (options) => runPublicAuditV2PerformanceRun(options),
    measureAccessibility: (options) => runPublicAuditV2AccessibilityRun(options),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    () => {
      process.stdout.write(serializePublicAuditV2BrowserRunFailure(["runtime_failed"]));
      process.exitCode = PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.runtimeFailed;
    },
  );
}
