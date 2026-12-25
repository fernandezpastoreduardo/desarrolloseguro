/**
 * Dos cargas independientes para la etapa de consentimiento (T2b, tarea 3a de
 * `agentic-guidelines/desarrollo-seguro/public-audit-v2-mvp-integration.md`, sección 7).
 *
 * Cada carga es una observación propia con navegador nuevo, sin interacción y con su propio presupuesto (la
 * observación de cada llamada abre su contexto y su límite). Se ejecutan en orden, una después de otra, y ninguna
 * depende de la otra. El resultado de cada carga se traduce a `ConsentStagePublicationLoad`, la entrada por carga del
 * glue puro. Este módulo no decide la etapa, no lee la política de cookies y no toca el informe.
 */
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import type { PublicAuditV2BrowserObserveOptions } from "./public-audit-v2-browser-coordinator-client.js";
import {
  diagnoseBrowserObservationError,
  diagnoseUnexpectedObservation,
  type PublicAuditV2BrowserDiagnostic,
} from "./public-audit-v2-browser-diagnostic.js";
import type { ConsentStagePublicationLoad } from "./public-audit-v2-consent-stage-publication-types.js";
import { CONSENT_STAGE_LOAD_VIEWPORT } from "./public-audit-v2-browser-context.js";

/** Número de cargas independientes que necesita la etapa de consentimiento (dictamen y spec, sección 9, Q15). */
export const CONSENT_STAGE_LOAD_COUNT = 2;

/** Opciones de cada carga: solo la captura previa a elegir. Sin observación tras rechazar ni otras lecturas. */
export const CONSENT_STAGE_LOAD_OPTIONS: PublicAuditV2BrowserObserveOptions = { afterReject: false, consentStage: true };

/**
 * Resultado de las dos cargas. `durationsMs` mide cada carga por separado (T2b-AC2): su suma es el tiempo de la etapa.
 * Se mide siempre, también si una carga falla. La publicación de estos tiempos llega con T3 y T5.
 */
export type ConsentStageLoadsOutcome =
  | {
      readonly ok: true;
      readonly loads: readonly [ConsentStagePublicationLoad, ConsentStagePublicationLoad];
      readonly durationsMs: readonly [number, number];
    }
  | {
      readonly ok: false;
      readonly diagnostics: readonly PublicAuditV2BrowserDiagnostic[];
      readonly durationsMs: readonly [number, number];
    };

type Observe = (
  targetUrl: string,
  signal: AbortSignal,
  options: PublicAuditV2BrowserObserveOptions,
) => Promise<PublicAuditV2BrowserObservation>;

/**
 * Ejecuta las dos cargas en orden. Una carga que lanza o devuelve algo fuera de contrato no impide ejecutar la
 * siguiente; el resultado es `ok` solo si las dos llegaron a observación (`observed` o `failed`). Un `failed` es una
 * carga válida con su código de fallo: el glue lo publica como `indeterminate`.
 */
export async function observeConsentStageLoads(
  observe: Observe,
  targetUrl: string,
  signal: AbortSignal,
): Promise<ConsentStageLoadsOutcome> {
  const loads: ConsentStagePublicationLoad[] = [];
  const diagnostics: PublicAuditV2BrowserDiagnostic[] = [];
  const durationsMs: number[] = [];
  for (let index = 0; index < CONSENT_STAGE_LOAD_COUNT; index += 1) {
    const startedAt = performance.now();
    const attempt = await observeOne(observe, targetUrl, signal);
    durationsMs.push(performance.now() - startedAt);
    if ("diagnostic" in attempt) diagnostics.push(attempt.diagnostic);
    else loads.push(consentStageLoadOf(attempt.observation));
  }
  const timing = [durationsMs[0], durationsMs[1]] as const;
  if (diagnostics.length > 0 || loads.length !== CONSENT_STAGE_LOAD_COUNT) return { ok: false, diagnostics, durationsMs: timing };
  return { ok: true, loads: [loads[0], loads[1]], durationsMs: timing };
}

/**
 * Traduce una observación de carga a la entrada por carga del glue. El snapshot y los nodos de control salen de la
 * captura; si la captura falta o es un fallo de lectura, no hay snapshot y el adaptador lo trata como fallo de lectura.
 * `cleanProfile` y `passiveObservation` son ciertos por diseño: cada carga abre un contexto nuevo y no interactúa.
 * `viewport` es el de la carga (1350×940): la observación lo fija solo para las cargas de la etapa de consentimiento.
 * `storageReadComplete` (D4, decisión del agente principal, opción B): es `true` solo si la observación terminó `observed`
 * (una lectura cortada por tiempo, presupuesto o aborto deja la observación `failed`, no hay lectura parcial observada)
 * y no se descartó ninguna entrada de cookies ni de almacenamiento (`discardedEntries` = 0). Las cargas son las de
 * consentimiento, así que la lectura es la de la carga inicial, antes de elegir.
 */
export function consentStageLoadOf(observation: PublicAuditV2BrowserObservation): ConsentStagePublicationLoad {
  const capture = observation.consentStageCapture;
  const readable = capture !== undefined && "snapshot" in capture ? capture : undefined;
  return {
    browser: observation,
    snapshot: readable?.snapshot,
    controlNodes: readable?.controlNodes ?? [],
    ...(readable?.floatingCookieNotice === true ? { floatingCookieNotice: true as const } : {}),
    cleanProfile: true,
    passiveObservation: true,
    storageReadComplete: observation.status === "observed" && observation.unreadEntries === 0,
    viewport: CONSENT_STAGE_LOAD_VIEWPORT,
  };
}

async function observeOne(
  observe: Observe,
  targetUrl: string,
  signal: AbortSignal,
): Promise<{ observation: PublicAuditV2BrowserObservation } | { diagnostic: PublicAuditV2BrowserDiagnostic }> {
  let observation: PublicAuditV2BrowserObservation;
  try {
    observation = await observe(targetUrl, signal, CONSENT_STAGE_LOAD_OPTIONS);
  } catch (error) {
    return { diagnostic: diagnoseBrowserObservationError(error) };
  }
  if (observation?.status !== "observed" && observation?.status !== "failed") {
    return { diagnostic: diagnoseUnexpectedObservation() };
  }
  return { observation };
}
