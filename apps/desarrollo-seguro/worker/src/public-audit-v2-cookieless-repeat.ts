import type { BrowserContext, Page } from "playwright";
import { closeNewPagesExcept } from "./public-audit-v2-browser-context.js";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { ThirdPartyRequestTracker, type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import type { CookielessDiagnosticCause, CookielessDiagnosticEmitter, CookielessDiagnosticStage } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { CookielessProofs, RepeatProofOutcome, StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";
import { repeatedIdentifierFingerprints } from "./public-audit-v2-identifier-fingerprints.js";

/**
 * Pruebas sin cookies de una observación (C2b y criterio temporal de «almacenado»; spec:
 * public-audit-v2-cookieless-identifier-tracking.md). Un único recorrido produce ambas pruebas:
 *
 * 1. **Instantánea previa.** Antes de iniciar la recarga se leen las huellas de los valores guardados. Es la única
 *    prueba temporal de «almacenado»: lo que no estaba aquí no puede acreditar nada.
 * 2. **Recarga** en el mismo contexto (`page.reload`). Sus peticiones válidas alimentan «almacenado» (huella presente
 *    en la instantánea) y «repetido» (huella presente también en la primera carga).
 * 3. **Contexto limpio** con la misma política de red: «repetido» exige que la huella no aparezca allí.
 *
 * Presupuesto total de 30 s desde el inicio: al agotarse, `budget`. Cualquier fallo o carga incompleta da `failed`:
 * nunca se acusa con evidencia parcial. Si falla la lectura previa, «almacenado» es `failed` (diagnóstico
 * `stored_values_read_failed`), pero la recarga sigue para la prueba «repetido», que es independiente.
 * El contexto limpio se cierra siempre. Este módulo no conoce la política de red: la recibe como fábrica de contexto.
 */

export const COOKIELESS_REPEAT_BUDGET_MS = 30_000;

export type RepeatProbeDeps = {
  /** Página de la primera carga, en su contexto principal. */
  page: Page;
  /** Hostname solicitado por la observación: el de la propia portada no cuenta como tercero. */
  requestedHostname: string;
  /** Huellas válidas de la primera carga por proveedor (prueba «repetido»). */
  firstLoad: ReadonlyMap<string, readonly string[]>;
  /** Huellas de los valores guardados en este instante. Se llama ANTES de la recarga; nunca lanza hacia fuera sin causa. */
  readStoredFingerprints: () => Promise<readonly string[]>;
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

type ProbeState = {
  stage: CookielessDiagnosticStage;
  clean: BrowserContext | undefined;
  /** Fijado en cuanto se conoce: un fallo real de «almacenado» no se degrada a presupuesto. */
  stored: StoredProofOutcome | undefined;
};

export async function runCookielessProofProbe(deps: RepeatProbeDeps): Promise<CookielessProofs> {
  const budgetMs = deps.budgetMs ?? COOKIELESS_REPEAT_BUDGET_MS;
  const startedAt = performance.now();
  const budget = new AbortController();
  const budgetTimer = setTimeout(() => budget.abort(), budgetMs);
  const signal = AbortSignal.any([budget.signal, deps.signal]);
  const state: ProbeState = { stage: "stored_values", clean: undefined, stored: undefined };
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
      return { stored: state.stored ?? { status: "budget" }, repeat: { status: "budget" } };
    }
    const failed: CookielessProofs = { stored: state.stored ?? { status: "failed" }, repeat: { status: "failed" } };
    if (deps.signal.aborted) {
      deps.emit(state.stage, "probe_aborted");
      return failed;
    }
    if (error instanceof RecorderFailure) return failed;
    const causeCode = error instanceof ProbeStepFailure ? error.causeCode : state.stage === "repeat_reload" ? "reload_failed" : "clean_context_failed";
    deps.emit(state.stage, causeCode);
    return failed;
  } finally {
    clearTimeout(budgetTimer);
    await state.clean?.close().catch(() => undefined);
  }
}

type RunContext = { signal: AbortSignal; startUrl: string; startedAt: number; budgetMs: number };

async function runSteps(deps: RepeatProbeDeps, state: ProbeState, run: RunContext): Promise<CookielessProofs> {
  const remainingMs = (): number => Math.max(1, run.budgetMs - (performance.now() - run.startedAt));
  const loadOptions = { requestedHostname: deps.requestedHostname, quietWindowMs: deps.quietWindowMs, quietMaxWaitMs: deps.quietMaxWaitMs, signal: run.signal, remainingMs };

  // Instantánea previa a la recarga: el valor debe existir ya aquí para que la petición de la recarga lo acredite.
  const snapshot = await takeStoredSnapshot(deps, run.signal);
  if (snapshot === null) state.stored = { status: "failed" };

  state.stage = "repeat_reload";
  const reloadRecorder = deps.createRecorder();
  const reloadEntries = await loadOnce(deps.page, reloadRecorder, loadOptions, (timeout) => deps.page.reload({ waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      throw asStepFailure(error, "reload_failed");
    });
  if (reloadRecorder.failed) throw new RecorderFailure("fingerprint_failed");
  const reloaded = reloadRecorder.fingerprintsByProvider(reloadEntries);
  const stored: StoredProofOutcome = snapshot === null ? { status: "failed" } : storedProofFromReload(snapshot, reloaded);
  state.stored = stored;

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

  const cleaned = [...cleanRecorder.fingerprintsByProvider(cleanEntries).values()].flat();
  const fingerprintsByProvider: Record<string, string[]> = {};
  for (const providerId of [...deps.firstLoad.keys()].sort(compareText)) {
    const fingerprints = repeatedIdentifierFingerprints(deps.firstLoad.get(providerId) ?? [], reloaded.get(providerId) ?? [], cleaned);
    if (fingerprints.length > 0) fingerprintsByProvider[providerId] = fingerprints;
  }
  const repeat: RepeatProofOutcome = { status: "completed", providerIds: Object.keys(fingerprintsByProvider), fingerprintsByProvider };
  return { stored, repeat };
}

/**
 * Lee las huellas de los valores guardados. Un fallo (no por parada ni presupuesto) se emite con su causa cerrada y
 * devuelve `null`. Si la señal ya está activa, el error se propaga: lo clasifica el llamador con la señal.
 */
async function takeStoredSnapshot(deps: RepeatProbeDeps, signal: AbortSignal): Promise<readonly string[] | null> {
  try {
    return await deps.readStoredFingerprints();
  } catch (error) {
    if (signal.aborted) throw error;
    deps.emit("stored_values", "stored_values_read_failed");
    return null;
  }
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
