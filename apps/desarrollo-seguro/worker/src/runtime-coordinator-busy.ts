/**
 * Línea explícita de «slot ocupado» del coordinador (DG4). El coordinador la escribe antes de aceptar la petición,
 * así que reintentar no repite ninguna ejecución. La comparten el ejecutor V1 y el intercambio V2: ambos hablan con
 * el mismo coordinador y ninguno debe tomarla por una respuesta final.
 */
export const RUNTIME_COORDINATOR_BUSY_MESSAGE = "coordinator_busy";

/** Intervalo entre reintentos ante «slot ocupado». Solo se reintenta con la línea explícita de ocupado. */
export const RUNTIME_COORDINATOR_BUSY_RETRY_INTERVAL_MS = 500;

/** Exactamente `{protocolVersion: 1, slot: "busy"}`: cualquier otra forma no es ocupado. */
export function isRuntimeCoordinatorBusyPayload(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === 2 &&
    (value as Record<string, unknown>).protocolVersion === 1 &&
    (value as Record<string, unknown>).slot === "busy";
}

/** Verdadero si la línea completa es la de ocupado. Una línea que no es JSON nunca lo es. */
export function isRuntimeCoordinatorBusyLine(line: string): boolean {
  if (!line.startsWith("{")) return false;
  let payload: unknown;
  try {
    payload = JSON.parse(line) as unknown;
  } catch {
    return false;
  }
  return isRuntimeCoordinatorBusyPayload(payload);
}

/** Espera antes del siguiente intento; un aborto la corta con `request_aborted`. */
export function waitBeforeBusyRetry(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("request_aborted"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("request_aborted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
