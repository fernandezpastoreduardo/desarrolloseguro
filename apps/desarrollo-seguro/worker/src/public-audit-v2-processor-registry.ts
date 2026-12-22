import { createPublicAuditV2TransportProcessor, type PublicAuditTransportRunnerV2 } from "./public-audit-v2-transport-processor.js";
import type { PublicAuditWorkerCompositionDependenciesV2 } from "./public-audit-worker-composition-v2.js";
import {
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
export function createPublicAuditV2ProcessorFactory(runner: PublicAuditTransportRunnerV2): ProcessorFactory {
  return (onProgress) => createPublicAuditV2TransportProcessor({
    runner,
    onProgress: (progress) => onProgress(progress),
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
  if (!resolvePublicAuditV2BrowserEnabled(environment)) {
    return createPublicAuditV2ProcessorFactory(dependencies.transportRunner);
  }
  return createPublicAuditV2BrowserProcessorFactory(
    dependencies,
    resolvePublicAuditV2BrowserRejectEnabled(environment),
    resolvePublicAuditV2BrowserCookielessEnabled(environment),
    resolvePublicAuditV2BrowserLiOptionsEnabled(environment),
    resolvePublicAuditV2BrowserPerformanceEnabled(environment),
    resolvePublicAuditV2ConsentStageEnabled(environment),
    resolvePublicAuditV2CookiePolicyReadEnabled(environment),
  );
}

/** El catálogo de rastreadores se crea la primera vez que el consumidor pide un procesador, no antes. */
function createPublicAuditV2BrowserProcessorFactory(
  dependencies: PublicAuditV2ProcessorRegistryDependencies,
  afterReject: boolean,
  cookieless: boolean,
  legitimateInterestOptions: boolean,
  performance: boolean,
  consentStage: boolean,
  cookiePolicyRead: boolean,
): ProcessorFactory {
  let catalog: PublicAuditTrackerCatalogV2 | undefined;
  return (onProgress) => {
    catalog ??= createDefaultPublicAuditTrackerCatalogV2();
    return createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: dependencies.transportRunner,
      coordinator: dependencies.browserCoordinator,
      catalog,
      afterReject,
      cookieless,
      legitimateInterestOptions,
      performance,
      consentStage,
      cookiePolicyRead,
      onProgress: (progress) => onProgress(progress),
    });
  };
}
