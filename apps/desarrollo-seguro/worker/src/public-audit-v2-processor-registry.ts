import type { PublicAuditWorkerCompositionDependenciesV2 } from "./public-audit-worker-composition-v2.js";

/**
 * Production V2 processor. Intentionally absent until the measurement deliveries (V2-3+)
 * register a real one: enabling the V2 worker without it aborts startup.
 */
export const publicAuditV2ProcessorFactory:
  PublicAuditWorkerCompositionDependenciesV2["createProcessor"] | undefined = undefined;
