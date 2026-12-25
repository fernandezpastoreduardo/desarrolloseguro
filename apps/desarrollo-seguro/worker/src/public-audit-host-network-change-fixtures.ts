/**
 * Solo para pruebas con Chromium real que navegan por la red (excluido del build por el sufijo -fixtures.ts).
 *
 * Chromium anula las peticiones en vuelo con net::ERR_NETWORK_CHANGED, tambien las de 127.0.0.1, cuando cambian las
 * direcciones del equipo (p. ej. arranca o para un contenedor). Excepcion acotada a la regla de no reintentar:
 * solo esa causa repite el escenario completo. No se amplia a otros errores.
 * Ver agentic-guidelines/desarrollo-seguro/ci-quality-worker-browser-tests.md.
 */
import type { BrowserNetworkFailureListener } from "./public-audit-browser-network-failure.js";

export const HOST_NETWORK_CHANGE_ATTEMPTS = 3;

export async function repeatOnHostNetworkChange(
  scenario: () => Promise<void>,
  report: (line: string) => void = (line) => { process.stderr.write(`${line}\n`); },
): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await scenario();
    } catch (error) {
      if (!String(error).includes("net::ERR_NETWORK_CHANGED")) throw error;
      if (attempt === HOST_NETWORK_CHANGE_ATTEMPTS) {
        throw new Error(`fixture_host_network_unstable: net::ERR_NETWORK_CHANGED en los ${attempt} intentos`, { cause: error });
      }
      report(`fixture_host_network_changed: intento ${attempt} anulado por net::ERR_NETWORK_CHANGED`);
    }
  }
}

/**
 * Para código que traduce el fallo de red a un código propio: el escenario entrega al código probado el receptor de la
 * causa interna y solo se repite si ese código declaró `network_changed`.
 */
export async function repeatOnReportedHostNetworkChange(
  scenario: (onNetworkFailure: BrowserNetworkFailureListener) => Promise<void>,
  report?: (line: string) => void,
): Promise<void> {
  await repeatOnHostNetworkChange(async () => {
    let networkChanged = false;
    try {
      await scenario((cause) => { networkChanged ||= cause === "network_changed"; });
    } catch (error) {
      if (!networkChanged) throw error;
      throw new Error("fixture_scenario_failed: net::ERR_NETWORK_CHANGED", { cause: error });
    }
  }, report);
}
