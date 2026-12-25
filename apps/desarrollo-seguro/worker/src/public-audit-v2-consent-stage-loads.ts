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
  const attempts: ConsentStageAttempt[] = [];
  for (let index = 0; index < CONSENT_STAGE_LOAD_COUNT; index += 1) attempts.push(await timedAttempt(observe, targetUrl, signal));
  // Dos cargas que difieren en las claves o cookies que ven pueden estar leyendo la misma página en instantes distintos
  // (una clave escrita tarde). Una única tercera carga decide cuál de las dos coincide con ella; sin pareja idéntica, se
  // conservan las dos primeras y la etapa sigue declarándolas discordantes.
  const [first, second] = attempts;
  if (first !== undefined && second !== undefined && statesDiffer(first, second)) {
    const third = await timedAttempt(observe, targetUrl, signal);
    const pair = pairThatAgrees(first, second, third);
    if (pair !== null) attempts.splice(0, attempts.length, ...pair);
  }
  const diagnostics: PublicAuditV2BrowserDiagnostic[] = [];
  const loads: ConsentStagePublicationLoad[] = [];
  for (const attempt of attempts) {
    if ("diagnostic" in attempt.result) diagnostics.push(attempt.result.diagnostic);
    else loads.push(consentStageLoadOf(attempt.result.observation));
  }
  const timing = [attempts[0]?.durationMs ?? 0, attempts[1]?.durationMs ?? 0] as const;
  if (diagnostics.length > 0 || loads.length !== CONSENT_STAGE_LOAD_COUNT) return { ok: false, diagnostics, durationsMs: timing };
  return { ok: true, loads: [loads[0], loads[1]], durationsMs: timing };
}

type ConsentStageAttempt = { readonly result: Awaited<ReturnType<typeof observeOne>>; readonly durationMs: number };

async function timedAttempt(observe: Observe, targetUrl: string, signal: AbortSignal): Promise<ConsentStageAttempt> {
  const startedAt = performance.now();
  const result = await observeOne(observe, targetUrl, signal);
  return { result, durationMs: performance.now() - startedAt };
}

/** Nombres de cookies y claves de almacenamiento de una carga observada (nunca valores); `null` si no hay lectura. */
function stateOf(attempt: ConsentStageAttempt): ReadonlySet<string> | null {
  if ("diagnostic" in attempt.result || attempt.result.observation.status !== "observed") return null;
  const { cookies, webStorage } = attempt.result.observation;
  return new Set([
    ...cookies.map((cookie) => `c:${cookie.domain}:${cookie.name}`),
    ...webStorage.map((entry) => `s:${entry.storageKind}:${entry.hostname}:${entry.keyName}`),
  ]);
}

const sameState = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((item) => b.has(item));
const containedIn = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => [...a].every((item) => b.has(item));

function statesDiffer(a: ConsentStageAttempt, b: ConsentStageAttempt): boolean {
  const left = stateOf(a);
  const right = stateOf(b);
  return left !== null && right !== null && !sameState(left, right);
}

/**
 * La pareja que ve lo mismo, preferida la que incluye la tercera carga. Solo se descarta la carga que ve MENOS que la
 * pareja (una clave escrita tarde que esa carga no alcanzó a ver); una carga que ve algo que las otras no ven nunca se
 * descarta: una cookie vista en una sola carga sigue siendo discordancia. `null` si ninguna pareja cumple.
 */
function pairThatAgrees(
  first: ConsentStageAttempt,
  second: ConsentStageAttempt,
  third: ConsentStageAttempt,
): readonly [ConsentStageAttempt, ConsentStageAttempt] | null {
  const [a, b, c] = [stateOf(first), stateOf(second), stateOf(third)];
  if (a === null || b === null || c === null) return null;
  if (sameState(b, c) && containedIn(a, c)) return [second, third];
  if (sameState(a, c) && containedIn(b, c)) return [first, third];
  return null;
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
