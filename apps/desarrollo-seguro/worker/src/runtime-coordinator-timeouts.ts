/**
 * The coordinator budget includes the base domain scan and public-policy
 * pages, separate 120-second privacy and performance browser observations,
 * runtime setup, and cleanup.
 */
export const RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS = 435_000;
export const RUNTIME_COORDINATOR_CLIENT_TIMEOUT_MS =
  RUNTIME_COORDINATOR_EXECUTION_TIMEOUT_MS + 5_000;
/**
 * Espera máxima del cliente mientras el coordinador responde «slot ocupado». Cubre el peor cierre de la
 * ejecución anterior (limpieza de contenedores, broker y volumen con sus timeouts). Pasado el presupuesto,
 * la petición falla como coordinador no disponible.
 */
export const RUNTIME_COORDINATOR_BUSY_RETRY_BUDGET_MS = 150_000;
