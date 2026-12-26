import { randomUUID } from "node:crypto";
import {
  parseScanTargetUrl,
  PRIVACY_BROWSER_BUDGET,
  type PublicAuditAccessibilityMeasurementV1,
  type PublicAuditPerformanceMeasurementV1,
} from "@desarrolloseguro/core";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
import {
  PublicAuditV2BrowserRunFailedError,
  parsePublicAuditV2AccessibilityRunOutputText,
  parsePublicAuditV2BrowserRunOutputText,
  parsePublicAuditV2PerformanceRunOutputText,
  readPublicAuditV2BrowserRunFailureText,
  serializePublicAuditV2BrowserRunInput,
} from "./public-audit-v2-browser-run-contract.js";
import {
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
  PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
} from "./public-audit-v2-performance-budget-limits.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import {
  parsePublicAuditV2BrowserProgressLine,
  type PublicAuditV2BrowserPhaseEvent,
} from "./public-audit-v2-browser-progress-line.js";

export type PublicAuditV2BrowserCoordinatorClientOptions = {
  exchange: PublicAuditV2BrowserCoordinatorExchange;
  createRequestId?: () => string;
};

/** Opciones de la observación. `afterReject: false` (o ausente) no cambia la entrada ni la expectativa. */
export type PublicAuditV2BrowserObserveOptions = {
  /** Identificador opaco del trabajo que pide la observación (UUID). Ausente = la petición no lleva jobId. */
  jobId?: string;
  afterReject?: boolean;
  /** Pide la medición sin cookies (C2a). `false` o ausente no cambia la entrada ni la expectativa. */
  cookieless?: boolean;
  /** Pide las lecturas del panel de opciones LI (pieza A). `false` o ausente no cambia la entrada ni la expectativa. */
  legitimateInterestOptions?: boolean;
  /** Pide la captura previa a elegir de la etapa de consentimiento (T2b, tarea 2). `false` o ausente no cambia la entrada. */
  consentStage?: boolean;
  /** Pide los recortes de una carga sin aviso; solo con `consentStage`. */
  visualEvidence?: boolean;
  clarityEvidence?: boolean;
  transparency?: boolean;
  /** Recibe el progreso en curso de la observación (E-2), ya validado frente a esta petición. Ausente = no se pide progreso. */
  onPhase?: (event: PublicAuditV2BrowserPhaseEvent) => void;
};

/** Opciones de la etapa de rendimiento: solo el identificador del trabajo. */
export type PublicAuditV2PerformanceRequestOptions = { jobId?: string };

/** Observación antes de elegir: la firma coincide con `observeBeforeChoice` del procesador V2. */
export type PublicAuditV2BrowserCoordinatorClient = {
  observe(
    targetUrl: string,
    signal: AbortSignal,
    options?: PublicAuditV2BrowserObserveOptions,
  ): Promise<PublicAuditV2BrowserObservation>;
  /**
   * Etapa de rendimiento (tarea 7b): una ejecución aparte en el coordinador que devuelve las dos filas de P7. Un fallo
   * del coordinador lanza `PublicAuditV2BrowserRunFailedError`; el procesador lo convierte en filas `not_measured_failed`.
   */
  measurePerformance(
    targetUrl: string,
    signal: AbortSignal,
    options?: PublicAuditV2PerformanceRequestOptions,
  ): Promise<PublicAuditPerformanceMeasurementV1[]>;
  /**
   * Medición de accesibilidad (ACC1): una ejecución aparte con entrada `accessibility` y el presupuesto de la etapa.
   * Devuelve una fila por perfil. Un fallo del coordinador lanza `PublicAuditV2BrowserRunFailedError`.
   */
  measureAccessibility(
    targetUrl: string,
    signal: AbortSignal,
    options?: PublicAuditV2AccessibilityRequestOptions,
  ): Promise<PublicAuditAccessibilityMeasurementV1[]>;
};

/** Opciones de la medición de accesibilidad: solo el identificador del trabajo. */
export type PublicAuditV2AccessibilityRequestOptions = { jobId?: string };

/**
 * Cliente del contrato W3/W4: construye la entrada con el presupuesto máximo de V1, la envía por el transporte
 * y valida la respuesta frente a su requestId y host. Un fallo del coordinador lanza
 * `PublicAuditV2BrowserRunFailedError` con códigos cerrados; un contrato roto lanza su error de contrato.
 */
export function createPublicAuditV2BrowserCoordinatorClient(
  options: PublicAuditV2BrowserCoordinatorClientOptions,
): PublicAuditV2BrowserCoordinatorClient {
  const createRequestId = options.createRequestId ?? randomUUID;
  return {
    async observe(targetUrl, signal, observeOptions) {
      const canonicalUrl = parseScanTargetUrl(targetUrl).targetUrl;
      const requestId = createRequestId();
      const afterReject = observeOptions?.afterReject === true;
      const cookieless = observeOptions?.cookieless === true;
      const legitimateInterestOptions = observeOptions?.legitimateInterestOptions === true;
      const consentStage = observeOptions?.consentStage === true;
      const visualEvidence = observeOptions?.visualEvidence === true;
      const clarityEvidence = observeOptions?.clarityEvidence === true;
      const transparency = observeOptions?.transparency === true;
      const line = serializePublicAuditV2BrowserRunInput({
        protocolVersion: 1,
        requestId,
        ...(observeOptions?.jobId === undefined ? {} : { jobId: observeOptions.jobId }),
        targetUrl: canonicalUrl,
        budget: {
          timeoutMs: PRIVACY_BROWSER_BUDGET.durationMs,
          maxRequests: PRIVACY_BROWSER_BUDGET.requests,
          maxReceivedBytes: PRIVACY_BROWSER_BUDGET.receivedBytes,
        },
        ...(afterReject ? { afterReject: true as const } : {}),
        ...(cookieless ? { cookieless: true as const } : {}),
        ...(legitimateInterestOptions ? { legitimateInterestOptions: true as const } : {}),
        ...(consentStage ? { consentStage: true as const } : {}),
        ...(visualEvidence ? { visualEvidence: true as const } : {}),
        ...(clarityEvidence ? { clarityEvidence: true as const } : {}),
        ...(transparency ? { transparency: true as const } : {}),
      });
      const onPhase = observeOptions?.onPhase;
      // Las líneas de progreso siempre se validan frente a la petición; sin receptor se descartan. Si no, quedarían en la
      // respuesta final y el parser fallaría con json_invalid (la etapa de consentimiento no pide progreso).
      const onProgressLine = (progressLine: string) => {
        const event = parsePublicAuditV2BrowserProgressLine(progressLine, requestId);
        onPhase?.(event);
      };
      const text = await options.exchange(line, signal, onProgressLine);
      const failureCodes = readPublicAuditV2BrowserRunFailureText(text);
      if (failureCodes !== null) throw new PublicAuditV2BrowserRunFailedError(failureCodes);
      return parsePublicAuditV2BrowserRunOutputText(text, {
        requestId, targetUrl: canonicalUrl, afterReject, cookieless, legitimateInterestOptions, consentStage, visualEvidence, clarityEvidence, transparency,
      }).observation;
    },
    async measurePerformance(targetUrl, signal, performanceOptions) {
      const canonicalUrl = parseScanTargetUrl(targetUrl).targetUrl;
      const requestId = createRequestId();
      const line = serializePublicAuditV2BrowserRunInput({
        protocolVersion: 1,
        requestId,
        ...(performanceOptions?.jobId === undefined ? {} : { jobId: performanceOptions.jobId }),
        targetUrl: canonicalUrl,
        budget: {
          timeoutMs: PRIVACY_BROWSER_BUDGET.durationMs,
          maxRequests: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_REQUESTS,
          maxReceivedBytes: PERFORMANCE_BUDGET_DEFAULT_STAGE_MAX_RECEIVED_BYTES,
        },
        performance: true as const,
      });
      const text = await options.exchange(line, signal);
      const failureCodes = readPublicAuditV2BrowserRunFailureText(text);
      if (failureCodes !== null) throw new PublicAuditV2BrowserRunFailedError(failureCodes);
      return parsePublicAuditV2PerformanceRunOutputText(text, { requestId }).performanceMeasurements;
    },
    async measureAccessibility(targetUrl, signal, accessibilityOptions) {
      const canonicalUrl = parseScanTargetUrl(targetUrl).targetUrl;
      const requestId = createRequestId();
      const line = serializePublicAuditV2BrowserRunInput({
        protocolVersion: 1,
        requestId,
        ...(accessibilityOptions?.jobId === undefined ? {} : { jobId: accessibilityOptions.jobId }),
        targetUrl: canonicalUrl,
        budget: { ...ACCESSIBILITY_STAGE_BUDGET },
        accessibility: true as const,
      });
      const text = await options.exchange(line, signal);
      const failureCodes = readPublicAuditV2BrowserRunFailureText(text);
      if (failureCodes !== null) throw new PublicAuditV2BrowserRunFailedError(failureCodes);
      return parsePublicAuditV2AccessibilityRunOutputText(text, { requestId }).accessibilityMeasurements;
    },
  };
}
