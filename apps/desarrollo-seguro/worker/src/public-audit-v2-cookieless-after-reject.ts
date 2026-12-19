import type { Page } from "playwright";
import type { CookielessDiagnosticCause, CookielessDiagnosticEmitter, CookielessDiagnosticStage } from "./public-audit-v2-cookieless-diagnostics.js";
import type { CookielessLoadRecorder } from "./public-audit-v2-cookieless-load-recorder.js";
import { loadOnce, ProbeStepFailure, raceAbort, type LoadOptions } from "./public-audit-v2-cookieless-load.js";
import type { CookielessAuxBudget, CookielessAuxStages } from "./public-audit-v2-cookieless-aux-budget.js";
import type { PublicAuditV2CookielessIdentifier } from "./public-audit-v2-browser-observation-types.js";
import type { StoredProofOutcome } from "./public-audit-v2-cookieless-result.js";
import { storedProofFromReload } from "./public-audit-v2-cookieless-stored-proof.js";

/**
 * Prueba «almacenado» TRAS RECHAZAR (spec: public-audit-v2-cookieless-identifier-tracking.md, «Variante tras rechazar»).
 * Es la misma prueba temporal que antes de elegir: instantánea de los valores guardados ANTES de la recarga, recarga en la
 * página ya tras el rechazo y coincidencia de huellas con una petición válida de esa recarga. No hay prueba «repetido» ni
 * contexto limpio en esta fase: reproducir el estado de rechazo en un contexto limpio no es fiable (límite documentado).
 *
 * Presupuesto propio de 15 s desde su inicio, con señal cooperativa. Un fallo real (lectura o recarga) es `failed`; el
 * agotamiento del presupuesto es `budget`. Sin instantánea no hay recarga: la prueba no puede acreditar nada.
 * Sin valores ni URLs: solo huellas comparadas en memoria y códigos de diagnóstico cerrados.
 */
export const COOKIELESS_AFTER_REJECT_BUDGET_MS = 15_000;

export type AfterRejectStoredProofDeps = {
  /** Página ya tras el rechazo verificado. */
  page: Page;
  requestedHostname: string;
  /** Huellas de los valores guardados en este instante, antes de la recarga. */
  readStoredFingerprints: () => Promise<readonly string[]>;
  /** Registro nuevo de la recarga; comparte la sal de la observación. */
  createRecorder: () => CookielessLoadRecorder;
  signal: AbortSignal;
  emit: CookielessDiagnosticEmitter;
  quietWindowMs: number;
  quietMaxWaitMs: number;
  /** Tiempo de la prueba. `0` o menos: no se ejecuta (sale en `budget`, sin leer ni recargar). */
  budgetMs?: number;
  /** Cupo propio de la recarga tras rechazar (una sola etapa); su agotamiento degrada solo esta prueba. */
  stages: CookielessAuxStages;
};

/** Fallo de la recarga o de la lectura con la etapa en curso; el registro de huellas ya emitió su diagnóstico. */
class RecorderFailure extends Error {}

/** Resultado de la prueba tras rechazar: reutiliza la forma de «almacenado» de antes de elegir. */
export async function runStoredProofAfterReject(deps: AfterRejectStoredProofDeps): Promise<StoredProofOutcome> {
  const budgetMs = deps.budgetMs ?? COOKIELESS_AFTER_REJECT_BUDGET_MS;
  if (budgetMs <= 0) {
    deps.emit("after_reject_reload", "budget_exceeded");
    return { status: "budget" };
  }
  const startedAt = performance.now();
  const halt = new AbortController();
  const budgetTimer = setTimeout(() => halt.abort(), budgetMs);
  const signal = AbortSignal.any([halt.signal, deps.signal]);
  const state: { stage: CookielessDiagnosticStage } = { stage: "stored_values" };
  const stageBudget = deps.stages.openStage();
  // Tope agregado ya agotado por otras etapas de la observación: la recarga no se ejecuta.
  if (stageBudget.exhausted) {
    clearTimeout(budgetTimer);
    deps.emit(state.stage, "budget_exceeded");
    return { status: "budget" };
  }
  stageBudget.signal.addEventListener("abort", () => halt.abort(), { once: true });
  const work = runAfterRejectSteps(deps, state, { signal, budgetMs, startedAt, budget: stageBudget });
  work.catch(() => undefined);
  try {
    return await raceAbort(work, signal);
  } catch (error) {
    // Agotar el cupo propio o el tiempo degrada solo esta prueba; la observación y su carga principal se conservan.
    if (halt.signal.aborted || performance.now() - startedAt >= budgetMs || deps.stages.exhausted) {
      deps.emit(state.stage, "budget_exceeded");
      return { status: "budget" };
    }
    if (deps.signal.aborted) {
      deps.emit(state.stage, "probe_aborted");
      return { status: "failed" };
    }
    if (error instanceof RecorderFailure) return { status: "failed" };
    const causeCode: CookielessDiagnosticCause = error instanceof ProbeStepFailure
      ? error.causeCode
      : state.stage === "after_reject_reload" ? "reload_failed" : "stored_values_read_failed";
    deps.emit(state.stage, causeCode);
    return { status: "failed" };
  } finally {
    clearTimeout(budgetTimer);
  }
}

async function runAfterRejectSteps(
  deps: AfterRejectStoredProofDeps,
  state: { stage: CookielessDiagnosticStage },
  run: { signal: AbortSignal; budgetMs: number; startedAt: number; budget: CookielessAuxBudget },
): Promise<StoredProofOutcome> {
  const remainingMs = (): number => Math.max(1, run.budgetMs - (performance.now() - run.startedAt));
  // Instantánea previa a la recarga. Sin ella no hay prueba: no se recarga.
  let snapshot: readonly string[];
  try {
    snapshot = await deps.readStoredFingerprints();
  } catch (error) {
    if (run.signal.aborted) throw error;
    deps.emit("stored_values", "stored_values_read_failed");
    return { status: "failed" };
  }

  state.stage = "after_reject_reload";
  const options: LoadOptions = {
    requestedHostname: deps.requestedHostname,
    quietWindowMs: deps.quietWindowMs,
    quietMaxWaitMs: deps.quietMaxWaitMs,
    signal: run.signal,
    remainingMs,
    budget: run.budget,
  };
  const recorder = deps.createRecorder();
  const entries = await loadOnce(deps.page, recorder, options, (timeout) => deps.page.reload({ waitUntil: "commit", timeout }))
    .catch((error: unknown) => {
      if (error instanceof ProbeStepFailure) throw error;
      if (run.signal.aborted) throw error;
      throw new ProbeStepFailure("reload_failed");
    });
  if (recorder.failed) throw new RecorderFailure("fingerprint_failed");
  return storedProofFromReload(snapshot, recorder.fingerprintsByProvider(entries));
}

/**
 * Traduce la prueba tras rechazar a la medición publicable: solo proveedores `stored`. `measured` significa que la prueba
 * «almacenado» se completó (con o sin proveedores); `not_measured_budget` y `not_measured_failed` no tienen pruebas
 * completadas ni proveedores.
 */
export function afterRejectCookielessIdentifier(outcome: StoredProofOutcome): PublicAuditV2CookielessIdentifier {
  if (outcome.status === "completed") {
    return {
      status: "measured",
      completedProofs: ["stored"],
      providers: outcome.providerIds.map((providerId) => ({ providerId, proof: "stored" as const })),
    };
  }
  return {
    status: outcome.status === "budget" ? "not_measured_budget" : "not_measured_failed",
    completedProofs: [],
    providers: [],
  };
}
