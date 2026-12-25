import { resolvePublicAuditV2TransparencyEnabled } from "./public-audit-v2-transparency-config.js";
import { resolvePublicAuditV2SecurityDimensionEnabled } from "./public-audit-v2-security-dimension-config.js";
import { resolvePublicAuditV2TransportFactsEnabled } from "./public-audit-v2-worker-config.js";
import { createPublicAuditV2TransportProcessor, type PublicAuditTransportRunnerV2 } from "./public-audit-v2-transport-processor.js";
import type { PublicAuditWorkerCompositionDependenciesV2 } from "./public-audit-worker-composition-v2.js";
import {
  resolvePublicAuditV2BrowserAccessibilityEnabled,
  resolvePublicAuditV2BrowserCookielessEnabled,
  resolvePublicAuditV2BrowserEnabled,
  resolvePublicAuditV2BrowserLiOptionsEnabled,
  resolvePublicAuditV2BrowserPerformanceEnabled,
  resolvePublicAuditV2BrowserRejectEnabled,
  resolvePublicAuditV2ConsentStageEnabled,
  resolvePublicAuditV2CookiePolicyReadEnabled,
} from "./public-audit-v2-browser-config.js";
import {
  createPublicAuditV2BrowserProcessorFromCoordinator,
} from "./public-audit-v2-browser-processor-from-coordinator.js";
import { createClarityEvidenceSealer } from "./public-audit-clarity-evidence-seal.js";
import { createVisualEvidenceSealer, loadVisualEvidenceKey } from "./public-audit-visual-evidence-seal.js";
import type { PublicAuditV2BrowserCoordinatorSocketOptions } from "./public-audit-v2-browser-coordinator-exchange.js";
import {
  createDefaultPublicAuditTrackerCatalogV2,
  type PublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";

type ProcessorFactory = NonNullable<PublicAuditWorkerCompositionDependenciesV2["createProcessor"]>;

/**
 * Production V2 processor (V2-3): network measurements through the isolated transport run reached over
 * the runtime coordinator. The consumer itself stays off unless `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED=true`.
 */
export function createPublicAuditV2ProcessorFactory(
  runner: PublicAuditTransportRunnerV2,
  transportFactsEnabled = false,
  securityDimension = false,
): ProcessorFactory {
  return (onProgress) => createPublicAuditV2TransportProcessor({
    runner,
    onProgress: (progress) => onProgress(progress),
    transportFactsEnabled,
    ...(securityDimension ? { securityDimension } : {}),
  });
}

export type PublicAuditV2ProcessorRegistryDependencies = {
  transportRunner: PublicAuditTransportRunnerV2;
  browserCoordinator: PublicAuditV2BrowserCoordinatorSocketOptions;
};

/**
 * Elige el procesador del consumidor según `DS_PUBLIC_AUDIT_V2_BROWSER_ENABLED`. Apagado (por defecto) devuelve
 * exactamente el procesador de red de siempre. Encendido registra el procesador con navegador, que también
 * mide la red primero. El consumidor sigue dependiendo de `DS_PUBLIC_AUDIT_V2_WORKER_ENABLED`.
 */
export function selectPublicAuditV2ProcessorFactory(
  environment: NodeJS.ProcessEnv,
  dependencies: PublicAuditV2ProcessorRegistryDependencies,
): ProcessorFactory {
  const transportFactsEnabled = resolvePublicAuditV2TransportFactsEnabled(environment);
  const securityDimension = resolvePublicAuditV2SecurityDimensionEnabled(environment);
  if (!resolvePublicAuditV2BrowserEnabled(environment)) {
    return createPublicAuditV2ProcessorFactory(
      dependencies.transportRunner, transportFactsEnabled, securityDimension,
    );
  }
  return createPublicAuditV2BrowserProcessorFactory(
    dependencies,
    resolvePublicAuditV2BrowserRejectEnabled(environment),
    resolvePublicAuditV2BrowserCookielessEnabled(environment),
    resolvePublicAuditV2BrowserLiOptionsEnabled(environment),
    resolvePublicAuditV2BrowserPerformanceEnabled(environment),
    resolvePublicAuditV2BrowserAccessibilityEnabled(environment),
    resolvePublicAuditV2ConsentStageEnabled(environment),
    resolvePublicAuditV2CookiePolicyReadEnabled(environment),
    resolvePublicAuditV2TransparencyEnabled(environment),
    transportFactsEnabled,
    securityDimension,
    // Sin clave no se piden imágenes: no se guarda ninguna y el tope de ausencia no se activa; el análisis sigue.
    loadVisualEvidenceKey(environment, (code) => process.stderr.write(`${JSON.stringify({ type: code })}\n`)),
  );
}

/** El catálogo de rastreadores se crea la primera vez que el consumidor pide un procesador, no antes. */
function createPublicAuditV2BrowserProcessorFactory(
  dependencies: PublicAuditV2ProcessorRegistryDependencies,
  afterReject: boolean,
  cookieless: boolean,
  legitimateInterestOptions: boolean,
  performance: boolean,
  accessibility: boolean,
  consentStage: boolean,
  cookiePolicyRead: boolean,
  transparency: boolean,
  transportFactsEnabled: boolean,
  securityDimension: boolean,
  evidenceKey: Buffer | null,
): ProcessorFactory {
  const sealVisualEvidence = evidenceKey === null ? undefined : createVisualEvidenceSealer(evidenceKey);
  const sealClarityEvidence = evidenceKey === null ? undefined : createClarityEvidenceSealer(evidenceKey);
  let catalog: PublicAuditTrackerCatalogV2 | undefined;
  return (onProgress, onActivity) => {
    catalog ??= createDefaultPublicAuditTrackerCatalogV2();
    return createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: dependencies.transportRunner,
      coordinator: dependencies.browserCoordinator,
      catalog,
      afterReject,
      cookieless,
      legitimateInterestOptions,
      performance,
      accessibility,
      consentStage,
      cookiePolicyRead,
      transparency,
      transportFactsEnabled,
      ...(sealVisualEvidence === undefined ? {} : { sealVisualEvidence }),
      ...(sealClarityEvidence === undefined ? {} : { sealClarityEvidence }),
      ...(securityDimension ? { securityDimension } : {}),
      onProgress: (progress) => onProgress(progress),
      onActivity,
    });
  };
}
