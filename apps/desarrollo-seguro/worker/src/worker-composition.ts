import { Pool } from "pg";
import { PostgresScanStore } from "@desarrolloseguro/persistence";
import { PostgresProviderCatalogStore } from "@desarrolloseguro/persistence/provider-catalog";
import { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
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
import { createJsonLineInternalAuditDiagnostic } from "./internal-audit-diagnostic-telemetry.js";
import {
  createPublicAuditWorkerCompositionV2,
  type PublicAuditWorkerCompositionDependenciesV2,
} from "./public-audit-worker-composition-v2.js";

export type ScanWorkerPublicAuditV2Options = {
  enabled: boolean;
  dependencies?: Omit<PublicAuditWorkerCompositionDependenciesV2, "pool">;
};

export function createScanWorker(
  environment: NodeJS.ProcessEnv,
  writeTelemetry?: (line: string) => void,
  publicAuditV2: ScanWorkerPublicAuditV2Options = { enabled: false },
) {
  const configuration = resolveScanWorkerConfiguration(environment);
  const pool = new Pool(resolveScanWorkerPoolConfig(environment));
  const store = new PostgresScanStore(pool);
  const providerCatalog = new PostgresProviderCatalogStore(pool);
  const scanExecutor = new RuntimeCoordinatorExecutor({
    socketPath: configuration.coordinatorSocketPath,
    expectedSocketUid: configuration.coordinatorUid,
    expectedSocketGid: configuration.coordinatorGid,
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
  const publicAuditLoop = createPublicAuditWorkerCompositionV2(
    { enabled: publicAuditV2.enabled },
    {
      ...publicAuditV2.dependencies,
      pool,
      loopOptions: {
        ...publicAuditV2.dependencies?.loopOptions,
        onDiagnostic: publicAuditV2.dependencies?.loopOptions?.onDiagnostic ?? ((event) => {
          writeTelemetry?.(`${JSON.stringify({ type: "public_audit_worker", stage: event.stage, code: event.code })}\n`);
        }),
      },
    },
  );
  let closePromise: Promise<void> | undefined;

  return {
    run: async (signal: AbortSignal) => {
      await providerCatalog.seedBundledCatalogIfMissing();
      const tasks: Array<(workerSignal: AbortSignal) => Promise<void>> = [
        (workerSignal) => runScanWorker(processor, {
          signal: workerSignal,
          idleDelayMs: configuration.idleDelayMs,
          errorDelayMs: configuration.errorDelayMs,
        }),
        (workerSignal) => runProviderCatalogScheduler({
          signal: workerSignal,
          refresh: (scheduledAt) => refreshProviderCatalog({
            store: providerCatalog,
            scheduledAt,
            signal: workerSignal,
          }).then(() => undefined),
          onError: () => writeTelemetry?.("provider_catalog_refresh_failed\n"),
          onSuccess: () => writeTelemetry?.("provider_catalog_refresh_completed\n"),
        }),
      ];
      if (publicAuditLoop) tasks.push((workerSignal) => publicAuditLoop.run(workerSignal));
      await runScanWorkerTasksV2(signal, tasks);
    },
    close: () => {
      closePromise ??= store.close();
      return closePromise;
    },
  };
}

/** Starts every configured worker loop with one shutdown signal and propagates the first failure. */
export async function runScanWorkerTasksV2(
  signal: AbortSignal,
  tasks: readonly ((signal: AbortSignal) => Promise<void>)[],
): Promise<void> {
  if (!isAbortSignal(signal) || !Array.isArray(tasks) || tasks.length < 1 ||
      tasks.some((task) => typeof task !== "function")) {
    throw new Error("scan_worker_tasks_configuration_invalid");
  }
  const shutdown = new AbortController();
  const forwardShutdown = () => shutdown.abort();
  if (signal.aborted) shutdown.abort();
  else signal.addEventListener("abort", forwardShutdown, { once: true });
  try {
    const results = await Promise.allSettled(tasks.map(async (task) => {
      try {
        await task(shutdown.signal);
      } catch (error) {
        shutdown.abort();
        throw error;
      }
    }));
    const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failure) throw failure.reason;
  } finally {
    signal.removeEventListener("abort", forwardShutdown);
  }
}

function isAbortSignal(value: unknown): value is AbortSignal {
  return value !== null && typeof value === "object" && typeof (value as AbortSignal).aborted === "boolean" &&
    typeof (value as AbortSignal).addEventListener === "function" &&
    typeof (value as AbortSignal).removeEventListener === "function";
}
