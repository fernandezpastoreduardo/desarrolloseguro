// Puerto y origen únicos de los e2e. playwright.config.ts fija DS_E2E_PORT antes de cargar este módulo
// (ensureE2ePort: valor explícito o puerto libre); workers y pruebas heredan ese valor.
// El paquete web no incluye @types/node; basta con declarar el entorno que se lee.
import { parseE2ePort } from "../../scripts/e2e-port.mjs";

declare const process: { readonly env: Record<string, string | undefined> };

const port = parseE2ePort(process.env.DS_E2E_PORT);
if (port === null) {
  throw new Error("DS_E2E_PORT no está definido: lo fija playwright.config.ts antes de cargar los e2e.");
}

export const E2E_PORT: number = port;
/** Host exacto que deben usar todas las peticiones del navegador, p. ej. "127.0.0.1:4173". */
export const E2E_HOST = `127.0.0.1:${E2E_PORT}`;
/** Origen sin barra final, p. ej. "http://127.0.0.1:4173". */
export const E2E_ORIGIN = `http://${E2E_HOST}`;
