// Puerto de los e2e de Playwright del paquete web (ver agentic-guidelines/desarrollo-seguro/test-plan.md, «Puerto de los e2e de web»).
//
// Si DS_E2E_PORT está definido y no vacío, se respeta (CI lo fija a 4173). Si no, se pide al sistema un puerto
// libre en 127.0.0.1 con listen(0) y se exporta en DS_E2E_PORT. playwright.config.ts lo llama una vez por ejecución:
// el servidor web, las pruebas y los workers heredan el mismo valor.

import { createServer } from "node:net";

const MIN_PORT = 1024;
const MAX_PORT = 65535;

// Devuelve el puerto pedido por el entorno o null si la variable falta o está vacía. Lanza si el valor no es válido.
export function parseE2ePort(raw) {
  if (raw === undefined || raw === "") return null;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < MIN_PORT || port > MAX_PORT) {
    throw new Error(`DS_E2E_PORT debe ser un entero entre ${MIN_PORT} y ${MAX_PORT} (recibido: ${raw}).`);
  }
  return port;
}

// Puerto libre asignado por el sistema en loopback. Hay una ventana mínima entre cerrar y reutilizarlo; vite usa --strictPort.
export function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("e2e_port_unavailable")));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

// Fija DS_E2E_PORT en env (por defecto process.env) y devuelve el puerto de la ejecución.
export async function ensureE2ePort(env = process.env, { findPort = findFreePort } = {}) {
  const requested = parseE2ePort(env.DS_E2E_PORT);
  if (requested !== null) return requested;
  const port = await findPort();
  env.DS_E2E_PORT = String(port);
  return port;
}
