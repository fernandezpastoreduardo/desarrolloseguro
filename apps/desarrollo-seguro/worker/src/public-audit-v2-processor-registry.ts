import { resolvePublicAuditV2TransportFactsEnabled } from "./public-audit-v2-worker-config.js";
import type { TlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";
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
  resolvePublicAuditV2ScoreV3DimensionsPublishEnabled,
  resolvePublicAuditV2ScoreV3Enabled,
} from "./public-audit-v2-score-v3-config.js";
import type { PublicAuditScoreV3PublicationOption } from "./public-audit-v2-score-v3-publication.js";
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
  recordTlsCertificateForensics?: TlsCertificateForensicsRecorder,
): ProcessorFactory {
  return (onProgress) => createPublicAuditV2TransportProcessor({
    runner,
    onProgress: (progress) => onProgress(progress),
    scoreV3,
    transportFactsEnabled,
    ...(recordTlsCertificateForensics === undefined ? {} : { recordTlsCertificateForensics }),
  });
}

export type PublicAuditV2ProcessorRegistryDependencies = {
  transportRunner: PublicAuditTransportRunnerV2;
  browserCoordinator: PublicAuditV2BrowserCoordinatorSocketOptions;
  /** Registro TLS-E interno de la medición de red. */
  recordTlsCertificateForensics?: TlsCertificateForensicsRecorder;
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
  const scoreV3: PublicAuditScoreV3PublicationOption = scoreV3Enabled
    ? { enabled: true, publishDimensions }
    : { enabled: false };
  const transportFactsEnabled = resolvePublicAuditV2TransportFactsEnabled(environment);
  if (!resolvePublicAuditV2BrowserEnabled(environment)) {
    return createPublicAuditV2ProcessorFactory(
      dependencies.transportRunner, scoreV3, transportFactsEnabled, dependencies.recordTlsCertificateForensics);
  }
  return createPublicAuditV2BrowserProcessorFactory(
    dependencies,
    resolvePublicAuditV2BrowserRejectEnabled(environment),
    resolvePublicAuditV2BrowserCookielessEnabled(environment),
    resolvePublicAuditV2BrowserLiOptionsEnabled(environment),
    resolvePublicAuditV2BrowserPerformanceEnabled(environment),
    resolvePublicAuditV2ConsentStageEnabled(environment),
    resolvePublicAuditV2CookiePolicyReadEnabled(environment),
    scoreV3,
    transportFactsEnabled,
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
  scoreV3: PublicAuditScoreV3PublicationOption,
  transportFactsEnabled: boolean,
): ProcessorFactory {
  let catalog: PublicAuditTrackerCatalogV2 | undefined;
  return (onProgress) => {
    catalog ??= createDefaultPublicAuditTrackerCatalogV2();
    return createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: dependencies.transportRunner,
      coordinator: dependencies.browserCoordinator,
      ...(dependencies.recordTlsCertificateForensics === undefined
        ? {} : { recordTlsCertificateForensics: dependencies.recordTlsCertificateForensics }),
      catalog,
      afterReject,
      cookieless,
      legitimateInterestOptions,
      performance,
      consentStage,
      cookiePolicyRead,
      scoreV3,
      transportFactsEnabled,
      onProgress: (progress) => onProgress(progress),
    });
  };
}
