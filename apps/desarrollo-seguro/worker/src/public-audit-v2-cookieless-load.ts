import type { Page } from "playwright";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { CookielessDiagnosticCause } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessAuxBudget } from "./public-audit-v2-cookieless-aux-budget.js";

/**
 * Carga auxiliar compartida por las pruebas sin cookies (recarga y contexto limpio de «repetido»; recarga de «almacenado»
 * tras rechazar). Navega, espera `load` y el reposo de red, y devuelve las peticiones registradas. Sin cambios de
 * comportamiento respecto a la versión anterior, que vivía en el módulo de la prueba «repetido».
 */

/** Fallo de un paso con causa cerrada; el resto de errores se clasifican por etapa. */
export class ProbeStepFailure extends Error {
  constructor(readonly causeCode: CookielessDiagnosticCause) {
    super(causeCode);
  }
}


export type LoadOptions = {
  requestedHostname: string;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  signal: AbortSignal;
  remainingMs: () => number;
  /** Cupo de la prueba auxiliar: los bytes de esta carga suman aquí, no en el contador principal. */
  budget: CookielessAuxBudget;
};

/**
 * Una carga auxiliar: navega, espera `load` y el reposo de red, y devuelve las peticiones registradas. El tracker y el
 * vigilante se quitan siempre de la página al terminar, para que no sigan escuchando después de la prueba.
 */
export async function loadOnce(
  page: Page,
  recorder: CookielessLoadRecorder,
  options: LoadOptions,
  navigate: (timeoutMs: number) => Promise<unknown>,
): Promise<PublicAuditV2BrowserThirdPartyRequest[]> {
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const tracker = new ThirdPartyRequestTracker(
    options.requestedHostname,
    counter,
    (request, entry) => recorder.recordTrackedRequest(request, entry),
    (response, entry) => recorder.recordTrackedResponse(response, entry),
    (bytes) => options.budget.addReceivedBytes(bytes),
  );
  const watch = new PageLoadWatch({ budgetMs: options.remainingMs(), quietWindowMs: options.quietWindowMs, quietMaxWaitMs: options.quietMaxWaitMs, signal: options.signal });
  tracker.attach(page);
  watch.attach(page);
  try {
    await navigate(options.remainingMs());
    tracker.adoptFinalHostname(page.url());
    if ((await watch.waitForLoad()) !== "loaded") throw new ProbeStepFailure("load_incomplete");
    if ((await watch.waitForQuiet()) !== "complete") throw new ProbeStepFailure("load_incomplete");
    return tracker.entries();
  } finally {
    watch.dispose();
    tracker.detach(page);
  }
}

/**
 * Rechaza cuando la señal combinada (presupuesto o parada de la observación) se activa, sin esperar a que la operación
 * pendiente de Playwright termine. La clasificación del motivo la hace el llamador mirando cada señal por separado.
 */
export function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new Error("cookieless_repeat_aborted"));
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}
