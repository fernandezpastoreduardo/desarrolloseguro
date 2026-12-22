import type { RuntimeCoordinatorExecutor } from "./runtime-coordinator-executor.js";
import type { PublicAuditTransportRunnerV2 } from "./public-audit-v2-network-stage.js";

/**
 * Runner de red del procesador V2 sobre el coordinador de runtime. Cada ejecución pide progreso de Localizar y Visitar
 * (E-2b); el ejecutor V1 conserva su firma, que recibe otro tipo de progreso.
 */
export function createPublicAuditV2TransportRunner(
  executor: Pick<RuntimeCoordinatorExecutor, "executeWithNetworkProgress">,
): PublicAuditTransportRunnerV2 {
  return {
    execute: (job, signal, onNetworkPhase) => executor.executeWithNetworkProgress(job, signal, onNetworkPhase),
  };
}
