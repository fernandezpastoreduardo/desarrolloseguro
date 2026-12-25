import type { Pool } from "pg";
import { PostgresPublicAuditJobStore } from "@desarrolloseguro/persistence/public-audit-job-store";
import { createPublicAuditWorkerCompositionV2, type PublicAuditWorkerCompositionDependenciesV2 } from "./public-audit-worker-composition-v2.js";
import { runPublicAuditV2LeaseRecovery } from "./public-audit-v2-lease-recovery.js";
import { resolvePublicAuditV2WorkerEnabled } from "./public-audit-v2-worker-config.js";
import { publicAuditV2WaitLimits, resolvePublicAuditV2Concurrency } from "./public-audit-v2-concurrency.js";

type ProcessorFactory = NonNullable<PublicAuditWorkerCompositionDependenciesV2["createProcessor"]>;

export type PublicAuditV2QueueConsumerDependencies = {
  pool: Pick<Pool, "query" | "connect">;
  /** Production registers a real processor in V2-3+; until then it is absent and enabling aborts. */
  createProcessor?: ProcessorFactory;
  loopOptions?: PublicAuditWorkerCompositionDependenciesV2["loopOptions"];
  recovery?: { intervalMs?: number; batchSize?: number };
};

/** Returns null when the V2 flag is off; aborts when enabled without a real processor. */
export function createPublicAuditV2QueueConsumer(
  environment: NodeJS.ProcessEnv,
  dependencies: PublicAuditV2QueueConsumerDependencies,
): { run(signal: AbortSignal): Promise<void> } | null {
  if (!resolvePublicAuditV2WorkerEnabled(environment)) return null;
  if (!dependencies.createProcessor) throw new Error("public_audit_v2_processor_unavailable");
  const concurrency = resolvePublicAuditV2Concurrency(environment);
  const { processorTimeoutMs, stallTimeoutMs } = publicAuditV2WaitLimits(concurrency);
  const loopOptions = {
    ...(processorTimeoutMs === undefined ? {} : { processorTimeoutMs, stallTimeoutMs }),
    ...dependencies.loopOptions,
  };
  // Un bucle por análisis simultáneo: cada uno reclama, renueva y publica el suyo.
  const loops = Array.from({ length: concurrency }, () => createPublicAuditWorkerCompositionV2({ enabled: true }, {
    pool: dependencies.pool,
    createProcessor: dependencies.createProcessor,
    loopOptions,
  })!);
  const jobStore = new PostgresPublicAuditJobStore(dependencies.pool);
  return {
    run: async (signal) => {
      // Si un bucle cae (parada del procesador sin confirmar), se paran los demás para que caiga el proceso entero.
      const stop = new AbortController();
      const abort = () => stop.abort();
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      try {
        await Promise.all([
          ...loops.map((loop) => loop.run(stop.signal)),
          runPublicAuditV2LeaseRecovery({
            recoverExpired: (limit) => jobStore.recoverExpired(limit),
            ...dependencies.recovery,
          }, stop.signal),
        ]);
      } finally {
        abort();
        signal.removeEventListener("abort", abort);
      }
    },
  };
}

/** Fails before any resource is opened when the flag is invalid or enabled without a real processor. */
export function assertPublicAuditV2StartupAllowed(
  environment: NodeJS.ProcessEnv,
  createProcessor?: ProcessorFactory,
): void {
  if (resolvePublicAuditV2WorkerEnabled(environment) && !createProcessor) {
    throw new Error("public_audit_v2_processor_unavailable");
  }
}
