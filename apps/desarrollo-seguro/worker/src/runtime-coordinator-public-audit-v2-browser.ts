import type { Socket } from "node:net";
import {
  PublicAuditV2BrowserContractError,
  PublicAuditV2BrowserRunFailedError,
  parsePublicAuditV2BrowserRunInputText,
  serializePublicAuditV2BrowserRunFailure,
  serializePublicAuditV2AccessibilityRunOutput,
  serializePublicAuditV2BrowserRunOutput,
  serializePublicAuditV2PerformanceRunOutput,
  type PublicAuditV2BrowserRunFailureCode,
  type PublicAuditV2BrowserRunInput,
  type PublicAuditV2BrowserRunResult,
} from "./public-audit-v2-browser-run-contract.js";
import {
  serializePublicAuditV2BrowserProgressLine,
  type PublicAuditV2BrowserPhaseEvent,
} from "./public-audit-v2-browser-progress-line.js";

/**
 * Operación V2 del coordinador (la ejecución Docker de W4). Nunca recibe entradas sin validar. Devuelve una observación
 * o, para una entrada `performance`, las dos filas de rendimiento.
 */
export type PublicAuditV2BrowserObserve = (
  input: PublicAuditV2BrowserRunInput,
  signal: AbortSignal,
  onPhase?: (event: PublicAuditV2BrowserPhaseEvent) => void,
) => Promise<PublicAuditV2BrowserRunResult>;

/**
 * Una petición V2 se reconoce por la clave `budget`, que ninguna petición V1 contiene. Así V1 no cambia:
 * las peticiones sin `budget` siguen su camino de siempre.
 */
export function isPublicAuditV2BrowserRequestText(text: string): boolean {
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.hasOwn(value, "budget");
  } catch {
    return false;
  }
}

/**
 * Frontera de confianza del paso 2a: el coordinador solo ejecuta `afterReject` si su propia bandera
 * `DS_PUBLIC_AUDIT_V2_BROWSER_REJECT_ENABLED` está activa. Con la bandera apagada responde con un fallo cerrado
 * y no llega a abrir ningún recurso Docker.
 */
export function guardPublicAuditV2AfterRejectRequests(
  observe: PublicAuditV2BrowserObserve,
  rejectEnabled: boolean,
): PublicAuditV2BrowserObserve {
  return async (input, signal, onPhase) => {
    if (input.afterReject === true && !rejectEnabled) throw new PublicAuditV2BrowserRunFailedError(["after_reject_disabled"]);
    return observe(input, signal, onPhase);
  };
}

/**
 * Frontera de confianza de la medición sin cookies (C2a): el coordinador solo ejecuta `cookieless` si su bandera
 * `DS_PUBLIC_AUDIT_V2_BROWSER_COOKIELESS_ENABLED` está activa. Con la bandera apagada responde `cookieless_disabled`.
 */
export function guardPublicAuditV2CookielessRequests(
  observe: PublicAuditV2BrowserObserve,
  cookielessEnabled: boolean,
): PublicAuditV2BrowserObserve {
  return async (input, signal, onPhase) => {
    if (input.cookieless === true && !cookielessEnabled) throw new PublicAuditV2BrowserRunFailedError(["cookieless_disabled"]);
    return observe(input, signal, onPhase);
  };
}

/**
 * Responde a una petición V2 con una única línea: la salida validada o el fallo con códigos cerrados.
 * Nunca rechaza: cada error se traduce a códigos del contrato, sin URLs ni valores.
 */
export async function answerPublicAuditV2BrowserRequest(
  requestText: string,
  observe: PublicAuditV2BrowserObserve,
  signal: AbortSignal,
  writeProgressLine?: (line: string) => void,
): Promise<string> {
  let input: PublicAuditV2BrowserRunInput;
  try {
    input = parsePublicAuditV2BrowserRunInputText(requestText);
  } catch (error) {
    return serializePublicAuditV2BrowserRunFailure(failureCodesOf(error));
  }
  try {
    const onPhase = writeProgressLine === undefined ? undefined
      : (event: PublicAuditV2BrowserPhaseEvent) => writeProgressLine(serializePublicAuditV2BrowserProgressLine(input.requestId, event));
    const result = await observe(input, signal, onPhase);
    if (input.performance === true) {
      if (!Array.isArray(result)) throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
      return serializePublicAuditV2PerformanceRunOutput(
        { protocolVersion: 1, requestId: input.requestId, performanceMeasurements: result },
        { requestId: input.requestId },
      );
    }
    if (input.accessibility === true) {
      if (!Array.isArray(result)) throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
      return serializePublicAuditV2AccessibilityRunOutput(
        { protocolVersion: 1, requestId: input.requestId, accessibilityMeasurements: result },
        { requestId: input.requestId },
      );
    }
    if (Array.isArray(result)) throw new PublicAuditV2BrowserContractError("output", ["output_shape_invalid"]);
    return serializePublicAuditV2BrowserRunOutput(
      { protocolVersion: 1, requestId: input.requestId, observation: result },
      {
        requestId: input.requestId,
        targetUrl: input.targetUrl,
        afterReject: input.afterReject === true,
        cookieless: input.cookieless === true,
        legitimateInterestOptions: input.legitimateInterestOptions === true,
        consentStage: input.consentStage === true,
        visualEvidence: input.visualEvidence === true,
        clarityEvidence: input.clarityEvidence === true,
        transparency: input.transparency === true,
      },
    );
  } catch (error) {
    return serializePublicAuditV2BrowserRunFailure(failureCodesOf(error));
  }
}

/** Ejecuta la petición V2 sobre el socket ya aceptado y lo cierra con la respuesta. */
export function dispatchPublicAuditV2BrowserRequest(options: {
  socket: Socket;
  requestText: string;
  observe: PublicAuditV2BrowserObserve;
  controller: AbortController;
  executionTimeoutMs: number;
  activeTasks: Set<Promise<void>>;
  onSettled: () => void;
}): void {
  const timer = setTimeout(() => options.controller.abort(), options.executionTimeoutMs);
  const writeProgressLine = (line: string): void => {
    if (!options.socket.destroyed) options.socket.write(line);
  };
  const task: Promise<void> = answerPublicAuditV2BrowserRequest(options.requestText, options.observe, options.controller.signal, writeProgressLine)
    .then((line) => {
      clearTimeout(timer);
      if (!options.socket.destroyed) options.socket.end(line);
    })
    .finally(() => {
      clearTimeout(timer);
      options.activeTasks.delete(task);
      options.onSettled();
    });
  options.activeTasks.add(task);
}

function failureCodesOf(error: unknown): PublicAuditV2BrowserRunFailureCode[] {
  if (error instanceof PublicAuditV2BrowserRunFailedError) return [...error.codes];
  if (error instanceof PublicAuditV2BrowserContractError) return [...error.issues];
  if (error instanceof Error && error.message === "request_aborted") return ["runtime_failed"];
  return ["browser_run_failed"];
}
