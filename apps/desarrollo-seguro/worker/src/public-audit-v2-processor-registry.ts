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
import type { PublicAuditV2BrowserCoordinatorSocketOptions } from "./public-audit-v2-browser-coordinator-exchange.js";
import {
  resolvePublicAuditV2ScoreV3DimensionsPublishEnabled,
  resolvePublicAuditV2ScoreV3Enabled,
} from "./public-audit-v2-score-v3-config.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";
import { resolvePublicAuditV3SecurityScoreEnabled } from "./public-audit-v3-security-producer.js";
import { resolvePublicAuditV4PartialScoreEnabled } from "./public-audit-v4-partial-score-config.js";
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
  scoreV3: PublicAuditScoreV3PublicationOption,
  transportFactsEnabled = false,
  securityDimension = false,
): ProcessorFactory {
  return (onProgress) => createPublicAuditV2TransportProcessor({
    runner,
    onProgress: (progress) => onProgress(progress),
    scoreV3,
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
  // La nota V3 y su bandera de dimensiones se resuelven aquí, con el resto de banderas, para que un valor inválido
  // aborte el arranque (T5b, F3-2). Las dimensiones solo importan con la nota V3 encendida.
  const scoreV3Enabled = resolvePublicAuditV2ScoreV3Enabled(environment);
  const publishDimensions = resolvePublicAuditV2ScoreV3DimensionsPublishEnabled(environment);
  // SEC4W-2: la nota con Seguridad solo cambia la salida con la nota V3 encendida y su propia bandera encendida.
  const securityScore = resolvePublicAuditV3SecurityScoreEnabled(environment);
  // DIC40D: la nota V4 parcial va detrás de su propia bandera (apagada por defecto); con ella apagada la opción no cambia.
  const partialScoreV4 = resolvePublicAuditV4PartialScoreEnabled(environment);
  const scoreV3: PublicAuditScoreV3PublicationOption = scoreV3Enabled
    ? {
      enabled: true,
      publishDimensions,
      ...(securityScore ? { securityScore: true } : {}),
      ...(partialScoreV4 ? { partialScoreV4: true } : {}),
    }
    : { enabled: false, ...(partialScoreV4 ? { partialScoreV4: true } : {}) };
  const transportFactsEnabled = resolvePublicAuditV2TransportFactsEnabled(environment);
  const securityDimension = resolvePublicAuditV2SecurityDimensionEnabled(environment);
  if (!resolvePublicAuditV2BrowserEnabled(environment)) {
    return createPublicAuditV2ProcessorFactory(
      dependencies.transportRunner, scoreV3, transportFactsEnabled, securityDimension,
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
    scoreV3,
    transportFactsEnabled,
    securityDimension,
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
  scoreV3: PublicAuditScoreV3PublicationOption,
  transportFactsEnabled: boolean,
  securityDimension: boolean,
): ProcessorFactory {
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
      scoreV3,
      transportFactsEnabled,
      ...(securityDimension ? { securityDimension } : {}),
      onProgress: (progress) => onProgress(progress),
      onActivity,
    });
  };
}
