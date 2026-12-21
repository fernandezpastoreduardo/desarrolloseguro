/** Petición anticipada lanzada por `public/early-data.js` antes de que cargue el paquete. */
export type EarlyDataEntry = { path: string; response: Promise<Response> };

export type EarlyDataHost = { __dsEarlyData?: EarlyDataEntry };

export type FetchLike = (path: string, init?: RequestInit) => Promise<Response>;

/** Entrega la petición anticipada de `path` una sola vez; null si no hay o corresponde a otra ruta. */
export function takeEarlyResponse(host: EarlyDataHost, path: string): Promise<Response> | null {
  const entry = host.__dsEarlyData;
  if (entry === undefined || entry.path !== path) return null;
  delete host.__dsEarlyData;
  return entry.response;
}

/**
 * Envuelve un fetch: un GET cuya ruta coincide con la petición anticipada usa esa respuesta (una vez).
 * Si la anticipada falla (red o respuesta no correcta) se hace la petición normal; nada se oculta,
 * el error real lo vuelve a producir la petición normal.
 */
export function createEarlyDataFetch(host: EarlyDataHost, fetchImpl: FetchLike): FetchLike {
  return async (path, init) => {
    const early = init?.method === undefined || init.method === "GET" ? takeEarlyResponse(host, path) : null;
    if (early !== null) {
      try {
        const response = await early;
        if (response.ok) return response;
        await response.body?.cancel();
      } catch {
        // Cae a la petición normal.
      }
    }
    return fetchImpl(path, init);
  };
}

/** Fetch de producción: misma interfaz que `fetch`, con la petición anticipada de la página. */
export const earlyDataFetch: FetchLike = (path, init) =>
  createEarlyDataFetch(globalThis as unknown as EarlyDataHost, (...args) => globalThis.fetch(...args))(path, init);
