import type { ScanFailureCode } from "./public-scan-contract.js";

const NO_REPORT_MESSAGE =
  "Todavía no hay un informe completo guardado para esta dirección.";

export const UNAVAILABLE_DOMAIN_MESSAGE =
  "Esta dirección no está disponible para consulta pública.";

export function getEmptyStateMessage(state: string): string {
  if (state === "updating") return "El informe aparecerá aquí cuando termine la comprobación.";
  if (state === "unavailable") return UNAVAILABLE_DOMAIN_MESSAGE;
  if (state === "failed") {
    return "El último análisis terminó sin generar un informe.";
  }
  return NO_REPORT_MESSAGE;
}

export function getScanFailureMessage(code: ScanFailureCode | null): string {
  if (code === "coordinator_unavailable") {
    return "El servicio de análisis no está disponible ahora.";
  }
  if (code === "coordinator_socket_untrusted" || code === "runtime_volume_failed") {
    return "No se pudo preparar el entorno aislado de análisis.";
  }
  if (code === "broker_failed") {
    return "No se pudo iniciar la comprobación del dominio.";
  }
  if (code === "egress_failed") {
    return "No se pudo completar la conexión pública con el dominio.";
  }
  if (code === "transport_failed") {
    return "El dominio no respondió por el transporte esperado.";
  }
  return "El análisis terminó con un error. Puedes intentarlo de nuevo.";
}
