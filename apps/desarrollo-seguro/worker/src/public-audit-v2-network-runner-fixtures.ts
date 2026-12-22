import type { ScanCheck } from "@desarrolloseguro/persistence";
import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";

/** Fases de red de una ejecución correcta: Localizar cierra con evidencia y Visitar se abre y cierra completa. */
export const SUCCESSFUL_NETWORK_PHASES: readonly PublicAuditV2NetworkPhaseEvent[] = [
  { stage: "target_resolution", code: "completed" },
  { stage: "navigation", code: "started" },
  { stage: "navigation", code: "completed" },
];

type NetworkRunExecute<T> = (
  job: unknown,
  signal: AbortSignal,
) => Promise<T>;

/**
 * Runner de red de prueba: ejecuta `execute` y, si termina, emite `phases` por `onNetworkPhase` como lo hace la
 * ejecución aislada. Un `execute` que lanza no emite nada, igual que un fallo real antes de cerrar las fases.
 */
export function withNetworkPhases<T extends { checks: readonly ScanCheck[] }>(
  execute: NetworkRunExecute<T>,
  phases: readonly PublicAuditV2NetworkPhaseEvent[] = SUCCESSFUL_NETWORK_PHASES,
) {
  return async (
    job: unknown,
    signal: AbortSignal,
    onNetworkPhase?: (event: PublicAuditV2NetworkPhaseEvent) => void,
  ): Promise<T> => {
    const result = await execute(job, signal);
    for (const event of phases) onNetworkPhase?.(event);
    return result;
  };
}

/** Runner de red de prueba que devuelve `checks` tras emitir las fases de una ejecución correcta. */
export function networkRunner(checks: readonly ScanCheck[]) {
  return withNetworkPhases(async () => ({ checks }));
}
