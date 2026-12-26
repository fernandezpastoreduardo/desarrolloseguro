import type { PublicAuditTransportRunnerV2 } from "./public-audit-v2-network-stage.js";
import { createCookiePolicyHttpsPort } from "./public-audit-v2-cookie-policy-https-port.js";
import { readPassiveCookiePolicy } from "./public-audit-v2-cookie-policy-passive-read.js";
import type { PublicAuditClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import type { PublicAuditVisualEvidenceSealer } from "./public-audit-visual-evidence-seal.js";
import type { ReadCookiePolicy } from "./public-audit-v2-consent-stage-decision.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import {
  createPublicAuditV2BrowserCoordinatorClient,
} from "./public-audit-v2-browser-coordinator-client.js";
import {
  createPublicAuditV2BrowserCoordinatorSocketExchange,
  type PublicAuditV2BrowserCoordinatorExchange,
  type PublicAuditV2BrowserCoordinatorSocketOptions,
} from "./public-audit-v2-browser-coordinator-exchange.js";
import type { PublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

export type CreatePublicAuditV2BrowserProcessorFromCoordinatorOptions = {
  runner: PublicAuditTransportRunnerV2;
  coordinator: PublicAuditV2BrowserCoordinatorSocketOptions;
  catalog: PublicAuditTrackerCatalogV2;
  onProgress(progress: { stage: string; code: string }): void;
  /** Aviso de paso interno terminado, para el plazo sin avance del bucle. */
  onActivity?(): void;
  /** Transporte inyectable para pruebas; en producción se crea el socket protegido a partir de `coordinator`. */
  exchange?: PublicAuditV2BrowserCoordinatorExchange;
  /** Pide `afterReject` a la observación del coordinador (paso 2a). Apagado por defecto. */
  afterReject?: boolean;
  /** Pide la medición sin cookies a la observación del coordinador (C2a). Apagado por defecto. */
  cookieless?: boolean;
  /** Pide las lecturas del panel de opciones LI (pieza A) a la observación del coordinador. Apagado por defecto. */
  legitimateInterestOptions?: boolean;
  /** Pide la captura previa a elegir de la etapa de consentimiento (T2b, tarea 2). Apagado por defecto. */
  consentStage?: boolean;
  /** Cifrado de la evidencia visual. Ausente = sin clave: no se piden imágenes. */
  sealVisualEvidence?: PublicAuditVisualEvidenceSealer;
  sealClarityEvidence?: PublicAuditClarityEvidenceSealer;
  /** Pide la medición de Transparencia a la observación del coordinador. Apagado por defecto. */
  transparency?: boolean;
  /** Pide la etapa de rendimiento (tarea 7b) como ejecución aparte del coordinador. Apagado por defecto. */
  performance?: boolean;
  /** Bandera de la medición de accesibilidad (ACC1). Ausente o `false`: no se entrega dependencia ni se abre ninguna ejecución. */
  accessibility?: boolean;
  /** Lectura pasiva de la política de cookies dentro de la etapa de consentimiento (3b-5b). Apagado por defecto. */
  cookiePolicyRead?: boolean;
  /** Nota V3 (T5b). Ausente o apagada, el informe no cambia. */
  /** Bandera de hechos de transporte. Apagada, el informe no cambia. */
  transportFactsEnabled?: boolean;
  /** Bandera de la dimensión de seguridad. Apagada, el informe no cambia. */
  securityDimension?: boolean;
};

/** Procesador V2 con navegador cuya observación previa a la elección la ejecuta el coordinador por su socket. */
export function createPublicAuditV2BrowserProcessorFromCoordinator(
  options: CreatePublicAuditV2BrowserProcessorFromCoordinatorOptions,
) {
  const exchange = options.exchange ?? createPublicAuditV2BrowserCoordinatorSocketExchange(options.coordinator);
  const client = createPublicAuditV2BrowserCoordinatorClient({ exchange });
  return createPublicAuditV2BrowserProcessor({
    runner: options.runner,
    catalog: options.catalog,
    onProgress: options.onProgress,
    ...(options.onActivity === undefined ? {} : { onActivity: options.onActivity }),
    afterReject: options.afterReject,
    cookieless: options.cookieless,
    legitimateInterestOptions: options.legitimateInterestOptions,
    consentStage: options.consentStage,
    ...(options.sealVisualEvidence === undefined ? {} : { sealVisualEvidence: options.sealVisualEvidence }),
    ...(options.sealClarityEvidence === undefined ? {} : { sealClarityEvidence: options.sealClarityEvidence }),
    transparency: options.transparency,
    ...(options.securityDimension === undefined ? {} : { securityDimension: options.securityDimension }),
    ...(options.transportFactsEnabled === undefined ? {} : { transportFactsEnabled: options.transportFactsEnabled }),
    observeBeforeChoice: (targetUrl, signal, observeOptions) => client.observe(targetUrl, signal, observeOptions),
    // Sin la bandera no se entrega dependencia: el procesador no ejecuta la etapa ni abre ningún contexto de rendimiento.
    ...(options.performance === true
      ? { measurePerformance: (targetUrl: string, signal: AbortSignal, performanceOptions?: { jobId?: string }) => client.measurePerformance(targetUrl, signal, performanceOptions) }
      : {}),
    // Sin la bandera de accesibilidad no se entrega dependencia: no se pide ninguna medición y el informe no cambia.
    ...(options.accessibility === true
      ? { measureAccessibility: (targetUrl: string, signal: AbortSignal, accessibilityOptions?: { jobId?: string }) => client.measureAccessibility(targetUrl, signal, accessibilityOptions) }
      : {}),
    // Sin la bandera no se entrega dependencia: no se abre ninguna conexión a la política de cookies.
    ...(options.cookiePolicyRead === true ? { readCookiePolicy: productionCookiePolicyReader() } : {}),
  });
}

/**
 * Lector de producción de la política de cookies (3b-5b): puerto HTTPS con resolución DNS pública, sin navegador. La
 * lista de hosts permitidos la calcula el lector a partir del sitio y de los CMP reconocidos.
 */
function productionCookiePolicyReader(): ReadCookiePolicy {
  const http = createCookiePolicyHttpsPort();
  return (input) => readPassiveCookiePolicy(input, { http }, { enabled: true });
}
