// Puerto y origen únicos de los e2e. DS_E2E_PORT permite que worktrees distintos
// ejecuten Playwright en paralelo sin chocar; por defecto se mantiene 4173 (CI).
// El paquete web no incluye @types/node; basta con declarar el entorno que se lee.
declare const process: { readonly env: Record<string, string | undefined> };

const DEFAULT_E2E_PORT = 4173;

function resolveE2ePort(raw: string | undefined): number {
  if (raw === undefined || raw === "") {
    return DEFAULT_E2E_PORT;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`DS_E2E_PORT debe ser un entero entre 1024 y 65535 (recibido: ${raw}).`);
  }
  return port;
}

export const E2E_PORT = resolveE2ePort(process.env.DS_E2E_PORT);
/** Host exacto que deben usar todas las peticiones del navegador, p. ej. "127.0.0.1:4173". */
export const E2E_HOST = `127.0.0.1:${E2E_PORT}`;
/** Origen sin barra final, p. ej. "http://127.0.0.1:4173". */
export const E2E_ORIGIN = `http://${E2E_HOST}`;
