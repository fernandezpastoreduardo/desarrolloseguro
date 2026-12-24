import { Pool } from "pg";
import { createTlsCertificateForensicsRecorder } from "./tls-certificate-forensics-recorder.js";
import { PostgresScanStore, PostgresTlsCertificateForensicsStore } from "@desarrolloseguro/persistence";
import { PostgresProviderCatalogStore } from "@desarrolloseguro/persistence/provider-catalog";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import { createPublicAuditV2TransportRunner } from "./public-audit-v2-transport-runner.js";
import { ProcessorAuditorClient } from "./processor-auditor-client.js";
import { ProcessorAuditorScanExecutor } from "./processor-auditor-scan-executor.js";
import { CatalogAwareScanExecutor } from "./catalog-aware-scan-executor.js";
import { ScanJobProcessor } from "./scan-job-processor.js";
import { createJsonLineScanJobTelemetry } from "./scan-job-telemetry.js";
import { resolveScanWorkerConfiguration } from "./worker-configuration.js";
import { resolveScanWorkerPoolConfig } from "./worker-pool-config.js";
import { runScanWorker } from "./worker-runtime.js";
import { runProviderCatalogScheduler } from "@desarrolloseguro/persistence/provider-catalog-scheduler";
import { refreshProviderCatalog } from "./provider-catalog-refresh.js";
import { selectPublicAuditV2ProcessorFactory } from "./public-audit-v2-processor-registry.js";
import { createPublicAuditV2QueueConsumer } from "./public-audit-v2-queue-consumer.js";
import { createJsonLinePublicAuditV2Diagnostic } from "./public-audit-v2-diagnostic-telemetry.js";
import { resolvePublicAuditV2WorkerEnabled } from "./public-audit-v2-worker-config.js";
import {
  resolvePublicAuditV2BrowserCookielessEnabled,
  resolvePublicAuditV2BrowserEnabled,
  resolvePublicAuditV2BrowserRejectEnabled,
} from "./public-audit-v2-browser-config.js";
import { createJsonLineInternalAuditDiagnostic } from "./internal-audit-diagnostic-telemetry.js";

export function createScanWorker(
  environment: NodeJS.ProcessEnv,
  writeTelemetry?: (line: string) => void,
) {
  resolvePublicAuditV2WorkerEnabled(environment);
  resolvePublicAuditV2BrowserEnabled(environment);
  resolvePublicAuditV2BrowserRejectEnabled(environment);
  resolvePublicAuditV2BrowserCookielessEnabled(environment);
  const configuration = resolveScanWorkerConfiguration(environment);
  const pool = new Pool(resolveScanWorkerPoolConfig(environment));
  const store = new PostgresScanStore(pool);
  const providerCatalog = new PostgresProviderCatalogStore(pool);
  const scanExecutor = new RuntimeCoordinatorExecutor({
    socketPath: configuration.coordinatorSocketPath,
    expectedSocketUid: configuration.coordinatorUid,
    expectedSocketGid: configuration.coordinatorGid,
  });
  // Con la verificación TLS apagada no hay grabador: nada se guarda aunque el sandbox envíe un registro.
  const recordTlsCertificateForensics = createTlsCertificateForensicsRecorder(
    environment,
    new PostgresTlsCertificateForensicsStore(pool),
    createJsonLineScanJobTelemetry(writeTelemetry),
  );
  const publicAuditV2Consumer = createPublicAuditV2QueueConsumer(environment, {
    pool,
    createProcessor: selectPublicAuditV2ProcessorFactory(environment, {
      ...(recordTlsCertificateForensics === undefined ? {} : { recordTlsCertificateForensics }),
      transportRunner: createPublicAuditV2TransportRunner(scanExecutor),
      browserCoordinator: {
        socketPath: configuration.coordinatorSocketPath,
        expectedSocketUid: configuration.coordinatorUid,
        expectedSocketGid: configuration.coordinatorGid,
      },
    }),
    loopOptions: { onDiagnostic: createJsonLinePublicAuditV2Diagnostic(writeTelemetry) },
  });
  const executor = new ProcessorAuditorScanExecutor(
    scanExecutor,
    new ProcessorAuditorClient({
      socketPath: configuration.processorAuditorSocketPath,
      expectedSocketUid: configuration.processorAuditorUid,
      expectedSocketGid: configuration.processorAuditorGid,
    }),
    environment.DS_RELEASE_REVISION ?? "",
    createJsonLineInternalAuditDiagnostic(writeTelemetry),
  );
  const catalogAwareExecutor = new CatalogAwareScanExecutor(executor, providerCatalog);
  const processor = new ScanJobProcessor(
    store,
    catalogAwareExecutor,
    undefined,
    undefined,
    createJsonLineScanJobTelemetry(writeTelemetry),
  );

  return {
    run: async (signal: AbortSignal) => {
      await providerCatalog.seedBundledCatalogIfMissing();
      await Promise.all([
        publicAuditV2Consumer?.run(signal),
        runScanWorker(processor, {
          signal,
          idleDelayMs: configuration.idleDelayMs,
          errorDelayMs: configuration.errorDelayMs,
        }),
        runProviderCatalogScheduler({
          signal,
          refresh: (scheduledAt) => refreshProviderCatalog({
            store: providerCatalog,
            scheduledAt,
            signal,
          }).then(() => undefined),
          onError: () => writeTelemetry?.("provider_catalog_refresh_failed\n"),
          onSuccess: () => writeTelemetry?.("provider_catalog_refresh_completed\n"),
        }),
      ]);
    },
    close: () => store.close(),
  };
}
