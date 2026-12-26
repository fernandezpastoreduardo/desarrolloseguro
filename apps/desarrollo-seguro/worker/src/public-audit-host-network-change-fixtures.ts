/**
 * Solo para pruebas con Chromium real que navegan por la red (excluido del build por el sufijo -fixtures.ts).
 *
 * Chromium anula las peticiones en vuelo con net::ERR_NETWORK_CHANGED, tambien las de 127.0.0.1, cuando cambian las
 * direcciones del equipo (p. ej. arranca o para un contenedor). Excepcion acotada a la regla de no reintentar:
 * solo esa causa repite el escenario completo. No se amplia a otros errores.
 * Ver agentic-guidelines/desarrollo-seguro/ci-quality-worker-browser-tests.md.
 */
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
