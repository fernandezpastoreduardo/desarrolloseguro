import type { BrowserContext, Page } from "playwright";
import type { DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { projectCookies, readWebStorage } from "./public-audit-v2-browser-state-readers.js";
import type { PublicAuditV2BrowserCookie, PublicAuditV2BrowserWebStorageEntry } from "./public-audit-v2-browser-observation-types.js";

/** Intervalo sin cambios que da por estable la lectura de cookies y almacenamiento, y plazo máximo de espera. */
export const STABLE_STATE_INTERVAL_MS = 500;
export const STABLE_STATE_MAX_WAIT_MS = 6_000;
/** Lecturas consecutivas iguales (la primera incluida) que dan el estado por estable: con 500 ms, 1,5 s sin cambios. */
export const STABLE_STATE_EQUAL_READS = 4;

export type StableStateOptions = {
  intervalMs: number;
  maxWaitMs: number;
  signal: AbortSignal;
};

export type StableBrowserState = {
  cookies: PublicAuditV2BrowserCookie[];
  webStorage: PublicAuditV2BrowserWebStorageEntry[];
  /** `true` si las lecturas seguidas coincidieron; `false` si se agotó el plazo con el estado todavía cambiando. */
  stable: boolean;
};

/**
 * Lee cookies y claves de almacenamiento (solo nombres) hasta que `STABLE_STATE_EQUAL_READS` lecturas seguidas, separadas por un intervalo, coinciden, con un
 * máximo. Una clave que la página escribe tarde (un tema, un identificador) no depende así del instante exacto de la lectura.
 * Los descartes de la lectura final se suman al contador de la observación; las lecturas intermedias no.
 */
export async function readStableBrowserState(
  page: Page,
  context: BrowserContext,
  counter: DiscardCounter,
  options: StableStateOptions,
): Promise<StableBrowserState> {
  const startedAt = Date.now();
  let previous: string | null = null;
  let equalReads = 1;
  for (;;) {
    const scratch: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
    const cookies = projectCookies(await context.cookies(), scratch);
    const webStorage = await readWebStorage(page, scratch);
    const signature = JSON.stringify([
      cookies.map((cookie) => `${cookie.domain}:${cookie.name}`).sort(),
      webStorage.map((entry) => `${entry.storageKind}:${entry.hostname}:${entry.keyName}`).sort(),
    ]);
    equalReads = signature === previous ? equalReads + 1 : 1;
    const stable = equalReads >= STABLE_STATE_EQUAL_READS;
    const outOfTime = Date.now() - startedAt + options.intervalMs > options.maxWaitMs;
    if (stable || outOfTime || options.signal.aborted) {
      counter.discardedEntries += scratch.discardedEntries;
      counter.unreadEntries += scratch.unreadEntries;
      return { cookies, webStorage, stable };
    }
    previous = signature;
    await new Promise<void>((resolve) => setTimeout(resolve, options.intervalMs));
  }
}
