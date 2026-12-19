import type { PerformanceCollectorProfileSettings, PerformanceCollectorNetworkConditions } from "./public-audit-v2-performance-collector-profiles.js";

/**
 * Limitación del perfil aplicada con comandos CDP (P1). Interfaz mínima: cualquier sesión CDP que tenga `send` sirve,
 * y en pruebas basta un doble que registre las llamadas.
 */
export type PerformanceCdpCommand = "Network.enable" | "Network.emulateNetworkConditions" | "Emulation.setCPUThrottlingRate";

export interface PerformanceCdpSender {
  send(method: PerformanceCdpCommand, params?: Record<string, unknown>): Promise<unknown>;
}

/** Parámetros de `Network.emulateNetworkConditions`. CDP expresa el ancho de banda en bytes por segundo. */
export type PerformanceCdpNetworkConditions = {
  offline: false;
  latency: number;
  downloadThroughput: number;
  uploadThroughput: number;
};

/** Convierte kbps (unidades de Lighthouse, 1 kbps = 1 024 bit/s) a bytes por segundo, como exige CDP. */
export function toCdpNetworkConditions(network: PerformanceCollectorNetworkConditions): PerformanceCdpNetworkConditions {
  return {
    offline: false,
    latency: network.latencyMs,
    downloadThroughput: (network.downloadKbps * 1024) / 8,
    uploadThroughput: (network.uploadKbps * 1024) / 8,
  };
}

/**
 * Aplica la limitación del perfil antes de navegar. El escritorio no envía ningún comando: su contexto nuevo no
 * tiene limitación. Los errores de CDP se propagan; el llamador los traduce a un resultado tipado.
 */
export async function applyPerformanceThrottling(
  sender: PerformanceCdpSender,
  settings: PerformanceCollectorProfileSettings,
): Promise<void> {
  if (settings.network !== null) {
    await sender.send("Network.enable");
    await sender.send("Network.emulateNetworkConditions", { ...toCdpNetworkConditions(settings.network) });
  }
  if (settings.cpu !== null) {
    await sender.send("Emulation.setCPUThrottlingRate", { rate: settings.cpu.rate });
  }
}
