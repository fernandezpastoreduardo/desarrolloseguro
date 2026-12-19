import type { BrowserContext, Page } from "playwright";
import { closeNewPagesExcept } from "./public-audit-v2-browser-context.js";
import type { CookielessDiagnosticCause, CookielessDiagnosticEmitter, CookielessDiagnosticStage } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import type { CookielessProofs, RepeatProofOutcome, StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";
import { repeatedIdentifierFingerprints } from "./public-audit-v2-identifier-fingerprints.js";
import { loadOnce, ProbeStepFailure, raceAbort, type LoadOptions } from "./public-audit-v2-cookieless-load.js";
import type { CookielessAuxBudget, CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";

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
 * Cada carga (recarga y contexto limpio) tiene su cupo auxiliar propio. Presupuesto total de 30 s desde el inicio: al
 * agotarse, `budget`. Cualquier fallo o carga incompleta da `failed`:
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
  /** Tiempo de esta prueba. `0` o menos: no se ejecuta (la prueba sale en `budget`). */
  budgetMs?: number;
  /** Cupos auxiliares de la prueba: la recarga y el contexto limpio abren cada uno el suyo. Su agotamiento degrada solo esta prueba. */
  stages: CookielessAuxStages;
};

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
  // Sin tiempo no se toca la página: la prueba sale en `budget` antes de cualquier lectura o recarga.
  if (budgetMs <= 0) {
    deps.emit("repeat_reload", "budget_exceeded");
    return { stored: { status: "budget" }, repeat: { status: "budget" } };
  }
  const startedAt = performance.now();
  // `halt` se aborta por tiempo o al agotarse el cupo de cualquier etapa; detiene el trabajo en curso.
  const halt = new AbortController();
  const budgetTimer = setTimeout(() => halt.abort(), budgetMs);
  const signal = AbortSignal.any([halt.signal, deps.signal]);
  const state: ProbeState = { stage: "stored_values", clean: undefined, stored: undefined };
  const startUrl = deps.page.url();
  const openStage = (): CookielessAuxBudget => {
    const stageBudget = deps.stages.openStage();
    stageBudget.signal.addEventListener("abort", () => halt.abort(), { once: true });
    return stageBudget;
  };
  const work = runSteps(deps, state, { signal, startUrl, startedAt, budgetMs, openStage });
  // Si el presupuesto o la parada ganan la carrera, el trabajo pendiente rechaza más tarde; ese rechazo no se usa.
  work.catch(() => undefined);
  try {
    return await raceAbort(work, signal);
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    // Agotar el cupo propio (peticiones o bytes) o el tiempo degrada solo esta prueba; lo medido antes se conserva.
    if (halt.signal.aborted || elapsedMs >= budgetMs || deps.stages.exhausted) {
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

type RunContext = {
  signal: AbortSignal;
  startUrl: string;
  startedAt: number;
  budgetMs: number;
  openStage: () => CookielessAuxBudget;
};

async function runSteps(deps: RepeatProbeDeps, state: ProbeState, run: RunContext): Promise<CookielessProofs> {
  const remainingMs = (): number => Math.max(1, run.budgetMs - (performance.now() - run.startedAt));
  const loadOptionsFor = (budget: CookielessAuxBudget): LoadOptions => ({
    requestedHostname: deps.requestedHostname,
    quietWindowMs: deps.quietWindowMs,
    quietMaxWaitMs: deps.quietMaxWaitMs,
    signal: run.signal,
    remainingMs,
    budget,
  });

  // Instantánea previa a la recarga: el valor debe existir ya aquí para que la petición de la recarga lo acredite.
  const snapshot = await takeStoredSnapshot(deps, run.signal);
  if (snapshot === null) state.stored = { status: "failed" };

  state.stage = "repeat_reload";
  const reloadBudget = run.openStage();
  // Si el tope agregado de la observación ya está agotado, la etapa nace agotada y no se recarga.
  if (reloadBudget.exhausted) throw new ProbeStepFailure("reload_failed");
  const reloadRecorder = deps.createRecorder();
  const reloadEntries = await loadOnce(deps.page, reloadRecorder, loadOptionsFor(reloadBudget), (timeout) => deps.page.reload({ waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      throw asStepFailure(error, "reload_failed");
    });
  if (reloadRecorder.failed) throw new RecorderFailure("fingerprint_failed");
  const reloaded = reloadRecorder.fingerprintsByProvider(reloadEntries);
  const stored: StoredProofOutcome = snapshot === null ? { status: "failed" } : storedProofFromReload(snapshot, reloaded);
  state.stored = stored;

  state.stage = "repeat_clean_context";
  const cleanBudget = run.openStage();
  if (cleanBudget.exhausted) throw new ProbeStepFailure("clean_context_failed");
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
  const cleanEntries = await loadOnce(cleanPage, cleanRecorder, loadOptionsFor(cleanBudget), (timeout) => cleanPage.goto(run.startUrl, { waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      throw asStepFailure(error, "clean_context_failed");
    });
  if (cleanRecorder.failed) throw new RecorderFailure("fingerprint_failed");

  const cleaned = [...cleanRecorder.fingerprintsByProvider(cleanEntries).values()].flat();
  // Sin prototipo: un providerId como `__proto__` o `constructor` se guarda como clave propia (ver result.ts).
  const fingerprintsByProvider: Record<string, string[]> = Object.create(null);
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

function asStepFailure(error: unknown, causeCode: CookielessDiagnosticCause): Error {
  return error instanceof ProbeStepFailure || error instanceof RecorderFailure ? (error as Error) : new ProbeStepFailure(causeCode);
}
