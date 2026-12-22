import type { PublicAuditV2NetworkPhaseEvent } from "./public-audit-v2-network-progress-line.js";
import type { TransportV1ProbeResult } from "./transport-v1-executor.js";
import type { NetworkProbeOperation } from "./transport-v1-probe-failure-contract.js";

/** Sondas que componen Visitar: TLS y cabeceras cuentan en Visitar, aunque TLS corra en paralelo a DNS. */
const VISIT_OPERATIONS: readonly NetworkProbeOperation[] = ["tls", "http-head", "http-get", "headers"];

export type NetworkPhaseTracker = {
  /** Registra el resultado de una sonda; `undefined` si falló sin resultado. Emite en cuanto la regla lo decide. */
  settle(operation: NetworkProbeOperation, probe: TransportV1ProbeResult | undefined): void;
  /** Llamar cuando todas las sondas han terminado: cierra Localizar como `partial` si DNS falló y otra sonda tiene evidencia. */
  finish(): void;
};

/**
 * Traduce el resultado de cada sonda a las fases de red (E-2b, especificación «Progreso en curso de red»).
 * Localizar = `dns`; Visitar = `tls`, `http-head`, `http-get` y `headers`. Una sonda tiene evidencia si su
 * resultado tiene alguna clave en `evidence`. El rastreador solo emite; no decide el resultado de la medición.
 */
export function createNetworkPhaseTracker(emit: (event: PublicAuditV2NetworkPhaseEvent) => void): NetworkPhaseTracker {
  let targetClosed = false;
  let navigationOpened = false;
  let navigationClosed = false;
  let visitSettled = 0;
  let visitWithEvidence = 0;
  let anyEvidence = false;

  const closeTarget = (code: "completed" | "partial"): void => {
    targetClosed = true;
    emit({ stage: "target_resolution", code });
  };

  const openNavigation = (): void => {
    if (navigationOpened) return;
    navigationOpened = true;
    emit({ stage: "navigation", code: "started" });
    closeNavigationIfReady();
  };

  const closeNavigationIfReady = (): void => {
    if (!navigationOpened || navigationClosed || visitSettled < VISIT_OPERATIONS.length) return;
    navigationClosed = true;
    const code = visitWithEvidence === VISIT_OPERATIONS.length ? "completed"
      : visitWithEvidence === 0 ? "failed"
        : "partial";
    emit({ stage: "navigation", code });
  };

  return {
    settle(operation, probe) {
      const hasEvidence = probe !== undefined && Object.keys(probe.evidence).length > 0;
      if (hasEvidence) anyEvidence = true;
      if (operation === "dns") {
        if (hasEvidence) {
          closeTarget("completed");
          openNavigation();
        }
        return;
      }
      visitSettled += 1;
      if (hasEvidence) visitWithEvidence += 1;
      closeNavigationIfReady();
    },
    finish() {
      if (targetClosed) return;
      if (!anyEvidence) return;
      closeTarget("partial");
      openNavigation();
    },
  };
}
