import { createPublicAuditV2TransportProcessor, type PublicAuditTransportRunnerV2 } from "./public-audit-v2-transport-processor.js";
import type { PublicAuditWorkerCompositionDependenciesV2 } from "./public-audit-worker-composition-v2.js";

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
