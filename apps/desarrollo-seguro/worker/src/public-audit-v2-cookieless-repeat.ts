import type { BrowserContext, Page } from "playwright";
import { closeNewPagesExcept } from "./public-audit-v2-browser-context.js";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import type { CookielessDiagnosticCause, CookielessDiagnosticEmitter, CookielessDiagnosticStage } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { RepeatProofOutcome } from "./public-audit-v2-cookieless-result.js";
import { repeatedIdentifierFingerprints } from "./public-audit-v2-identifier-fingerprints.js";

/**
 * Prueba «repetido» (C2b, spec: public-audit-v2-cookieless-identifier-tracking.md).
 * Recarga la página en el mismo contexto y carga la URL final en un contexto limpio. Un proveedor cuenta si alguna
 * huella de su petición válida aparece en la primera carga y en la recarga, y no aparece en el contexto limpio.
 *
 * Presupuesto total de 30 s desde el inicio de la prueba: al agotarse, `budget`. Cualquier fallo o carga incompleta
 * (una carga que no llega a `load` y reposo dentro de su plazo) da `failed`: nunca se acusa con una evidencia parcial.
 * El contexto limpio se cierra siempre. Este módulo no conoce la política de red: la recibe como fábrica de contexto.
 */

export const COOKIELESS_REPEAT_BUDGET_MS = 30_000;

export type RepeatProbeDeps = {
  /** Página de la primera carga, en su contexto principal. */
  page: Page;
  /** Hostname solicitado por la observación: el de la propia portada no cuenta como tercero. */
  requestedHostname: string;
  /** Huellas válidas de la primera carga por proveedor. */
  firstLoad: ReadonlyMap<string, readonly string[]>;
  /** Registro nuevo para cada carga auxiliar; comparte la sal de la observación. */
  createRecorder: () => CookielessLoadRecorder;
  /** Fábrica de contexto limpio con la misma política de red. Debe registrar el contexto para cerrarlo siempre. */
  openCleanContext: () => Promise<BrowserContext>;
  /** Señal de parada de la observación. */
  signal: AbortSignal;
  emit: CookielessDiagnosticEmitter;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  budgetMs?: number;
};

/** Fallo de un paso con causa cerrada; el resto de errores se clasifican por etapa. */
class ProbeStepFailure extends Error {
  constructor(readonly causeCode: CookielessDiagnosticCause) {
    super(causeCode);
  }
}

/** Una huella de la carga no se pudo calcular: el registro ya emitió su diagnóstico. */
class RecorderFailure extends Error {}

type ProbeState = { stage: CookielessDiagnosticStage; clean: BrowserContext | undefined };

export async function runRepeatedIdentifierProbe(deps: RepeatProbeDeps): Promise<RepeatProofOutcome> {
  const budgetMs = deps.budgetMs ?? COOKIELESS_REPEAT_BUDGET_MS;
  const startedAt = performance.now();
  const budget = new AbortController();
  const budgetTimer = setTimeout(() => budget.abort(), budgetMs);
  const signal = AbortSignal.any([budget.signal, deps.signal]);
  const state: ProbeState = { stage: "repeat_reload", clean: undefined };
  const startUrl = deps.page.url();
  const work = runSteps(deps, state, { signal, startUrl, startedAt, budgetMs });
  // Si el presupuesto o la parada ganan la carrera, el trabajo pendiente rechaza más tarde; ese rechazo no se usa.
  work.catch(() => undefined);
  try {
    return await raceAbort(work, signal);
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    if (budget.signal.aborted || elapsedMs >= budgetMs) {
      deps.emit(state.stage, "budget_exceeded");
      return { status: "budget" };
    }
    if (deps.signal.aborted) {
      deps.emit(state.stage, "probe_aborted");
      return { status: "failed" };
    }
    if (error instanceof RecorderFailure) return { status: "failed" };
    const causeCode = error instanceof ProbeStepFailure ? error.causeCode : state.stage === "repeat_reload" ? "reload_failed" : "clean_context_failed";
    deps.emit(state.stage, causeCode);
    return { status: "failed" };
  } finally {
    clearTimeout(budgetTimer);
    await state.clean?.close().catch(() => undefined);
  }
}

type RunContext = { signal: AbortSignal; startUrl: string; startedAt: number; budgetMs: number };

async function runSteps(deps: RepeatProbeDeps, state: ProbeState, run: RunContext): Promise<RepeatProofOutcome> {
  const remainingMs = (): number => Math.max(1, run.budgetMs - (performance.now() - run.startedAt));
  const loadOptions = { requestedHostname: deps.requestedHostname, quietWindowMs: deps.quietWindowMs, quietMaxWaitMs: deps.quietMaxWaitMs, signal: run.signal, remainingMs };

  state.stage = "repeat_reload";
  const reloadRecorder = deps.createRecorder();
  const reloadEntries = await loadOnce(deps.page, reloadRecorder, loadOptions, (timeout) => deps.page.reload({ waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      throw asStepFailure(error, "reload_failed");
    });
  if (reloadRecorder.failed) throw new RecorderFailure("fingerprint_failed");

  state.stage = "repeat_clean_context";
  const clean = await deps.openCleanContext().catch((error: unknown) => {
    throw asStepFailure(error, "clean_context_failed");
  });
  state.clean = clean;
  if (run.signal.aborted) throw new ProbeStepFailure("clean_context_failed");
  const cleanPage = await clean.newPage().catch((error: unknown) => {
    throw asStepFailure(error, "clean_context_failed");
  });
  closeNewPagesExcept(clean, cleanPage);
  const cleanRecorder = deps.createRecorder();
  const cleanEntries = await loadOnce(cleanPage, cleanRecorder, loadOptions, (timeout) => cleanPage.goto(run.startUrl, { waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      throw asStepFailure(error, "clean_context_failed");
    });
  if (cleanRecorder.failed) throw new RecorderFailure("fingerprint_failed");

  const reloaded = reloadRecorder.fingerprintsByProvider(reloadEntries);
  const cleaned = [...cleanRecorder.fingerprintsByProvider(cleanEntries).values()].flat();
  const fingerprintsByProvider: Record<string, string[]> = {};
  for (const providerId of [...deps.firstLoad.keys()].sort(compareText)) {
    const fingerprints = repeatedIdentifierFingerprints(deps.firstLoad.get(providerId) ?? [], reloaded.get(providerId) ?? [], cleaned);
    if (fingerprints.length > 0) fingerprintsByProvider[providerId] = fingerprints;
  }
  const providerIds = Object.keys(fingerprintsByProvider);
  return { status: "completed", providerIds, fingerprintsByProvider };
}

/** Orden determinista por código de unidad UTF-16, sin depender del locale. */
function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

type LoadOptions = {
  requestedHostname: string;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  signal: AbortSignal;
  remainingMs: () => number;
};

/**
 * Una carga auxiliar: navega, espera `load` y el reposo de red, y devuelve las peticiones registradas. El tracker y el
 * vigilante se quitan siempre de la página al terminar, para que no sigan escuchando después de la prueba.
 */
async function loadOnce(
  page: Page,
  recorder: CookielessLoadRecorder,
  options: LoadOptions,
  navigate: (timeoutMs: number) => Promise<unknown>,
): Promise<PublicAuditV2BrowserThirdPartyRequest[]> {
  const counter: DiscardCounter = { discardedEntries: 0 };
  const tracker = new ThirdPartyRequestTracker(
    options.requestedHostname,
    counter,
    (request, entry) => recorder.recordTrackedRequest(request, entry),
    (response, entry) => recorder.recordTrackedResponse(response, entry),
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

function asStepFailure(error: unknown, causeCode: CookielessDiagnosticCause): Error {
  return error instanceof ProbeStepFailure || error instanceof RecorderFailure ? (error as Error) : new ProbeStepFailure(causeCode);
}

/**
 * Rechaza cuando la señal combinada (presupuesto o parada de la observación) se activa, sin esperar a que la operación
 * pendiente de Playwright termine. La clasificación del motivo la hace el llamador mirando cada señal por separado.
 */
function raceAbort<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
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
