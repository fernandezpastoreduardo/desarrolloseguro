import type { Cookie, Frame, Page } from "playwright";
import { normalizeHostname } from "@desarrolloseguro/core";
import { type DiscardCounter } from "./public-audit-v2-browser-request-tracker.js";
import { hostnameFromUrl, isHttpUrl } from "./public-audit-v2-browser-urls.js";
import {
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  type PublicAuditV2BrowserCookie,
  type PublicAuditV2BrowserFailureCode,
  type PublicAuditV2BrowserWebStorageEntry,
} from "./public-audit-v2-browser-observation-types.js";
import type { NavigationCauseCode } from "./public-audit-v2-browser-navigation-cause.js";

/**
 * Lectores de estado del navegador (cookies y almacenamiento web) que solo proyectan metadatos.
 * No interactúan con la página: solo leen. Los usan la observación previa y la posterior al rechazo.
 */

/** Error interno con código cerrado. La observación lo traduce a su `failureCode`; nunca lleva texto libre. */
export class BrowserObservationError extends Error {
  constructor(
    readonly failureCode: PublicAuditV2BrowserFailureCode,
    readonly causeCode: NavigationCauseCode | null = null,
  ) {
    super(failureCode);
  }
}

function projectSameSite(value: Cookie["sameSite"] | undefined): PublicAuditV2BrowserCookie["sameSite"] {
  switch (value) {
    case "Strict":
      return "strict";
    case "Lax":
      return "lax";
    case "None":
      return "none";
    default:
      return "unspecified";
  }
}

/**
 * Proyecta solo metadatos de cookies; el valor se descarta antes de salir de este módulo.
 * Playwright devuelve una entrada por ruta: las que colisionan en (name, domain) se descartan, conservando la primera.
 */
export function projectCookies(cookies: readonly Cookie[], counter: DiscardCounter): PublicAuditV2BrowserCookie[] {
  const items: PublicAuditV2BrowserCookie[] = [];
  const identities = new Set<string>();
  for (const cookie of cookies) {
    const hostname = hostnameOrNull(cookie.domain.replace(/^\./u, ""));
    if (hostname === null) {
      counter.discardedEntries += 1;
      counter.unreadEntries += 1;
      continue;
    }
    const identity = `${cookie.name}\u0000${hostname}`;
    if (identities.has(identity)) {
      counter.discardedEntries += 1;
      continue;
    }
    if (items.length >= MAX_COOKIES) throw new BrowserObservationError("request_budget_exceeded");
    identities.add(identity);
    items.push({
      name: cookie.name,
      domain: hostname,
      secure: cookie.secure,
      httpOnly: cookie.httpOnly,
      sameSite: projectSameSite(cookie.sameSite),
      session: typeof cookie.expires !== "number" || cookie.expires === -1,
      setBy: "unknown",
    });
  }
  return items;
}

function hostnameOrNull(domain: string): string | null {
  try {
    return normalizeHostname(domain);
  } catch {
    return null;
  }
}

type StorageNames = { localKeys: string[]; sessionKeys: string[]; indexedDbNames: Array<string | null> };

/**
 * Lee solo nombres de claves y bases de datos de cada frame http(s); nunca valores.
 * Un frame que no puede exponer su almacenamiento (sandbox, desmontado) se ignora y cuenta como descartado.
 */
export async function readWebStorage(page: Page, counter: DiscardCounter): Promise<PublicAuditV2BrowserWebStorageEntry[]> {
  const entries: PublicAuditV2BrowserWebStorageEntry[] = [];
  const identities = new Set<string>();
  const push = (storageKind: PublicAuditV2BrowserWebStorageEntry["storageKind"], keyName: string, hostname: string): void => {
    const identity = `${storageKind}\u0000${keyName}\u0000${hostname}`;
    if (identities.has(identity)) {
      counter.discardedEntries += 1;
      return;
    }
    if (entries.length >= MAX_STORAGE_KEYS) throw new BrowserObservationError("request_budget_exceeded");
    identities.add(identity);
    entries.push({ storageKind, keyName, hostname });
  };
  for (const frame of page.frames()) {
    if (!isHttpUrl(frame.url())) continue;
    const hostname = hostnameFromUrl(frame.url());
    if (hostname === null) {
      counter.discardedEntries += 1;
      counter.unreadEntries += 1;
      continue;
    }
    let names: StorageNames;
    try {
      names = await readFrameStorageNames(frame);
    } catch {
      counter.discardedEntries += 1;
      counter.unreadEntries += 1;
      continue;
    }
    for (const keyName of names.localKeys) push("local_storage", keyName, hostname);
    for (const keyName of names.sessionKeys) push("session_storage", keyName, hostname);
    for (const keyName of names.indexedDbNames) {
      if (keyName === null || keyName.length === 0) {
        counter.discardedEntries += 1;
        counter.unreadEntries += 1;
        continue;
      }
      push("indexed_db", keyName, hostname);
    }
  }
  return entries;
}

/**
 * Se serializa y ejecuta dentro de la página: no puede usar constantes ni imports del módulo; solo `maxKeys`.
 *
 * Solo enumera hasta `maxKeys + 1` claves por almacenamiento: el uno extra basta para que el llamador detecte el
 * desbordamiento y falle con `request_budget_exceeded` sin materializar miles de nombres en la página. La longitud se
 * lee una vez; si no es un entero seguro, el frame se trata como no legible (lanza y el llamador lo descarta).
 */
async function readFrameStorageNames(frame: Frame): Promise<StorageNames> {
  return frame.evaluate(async (maxKeys: number) => {
    const readKeyNames = (storage: Storage): string[] => {
      const length = storage.length;
      if (!Number.isSafeInteger(length) || length < 0) throw new Error("storage_length_invalid");
      const names: string[] = [];
      const limit = Math.min(length, maxKeys + 1);
      for (let index = 0; index < limit; index += 1) {
        const key = storage.key(index);
        if (key !== null) names.push(key);
      }
      return names;
    };
    if (typeof indexedDB.databases !== "function") throw new Error("indexeddb_databases_unsupported");
    const databases = await indexedDB.databases();
    return {
      localKeys: readKeyNames(localStorage),
      sessionKeys: readKeyNames(sessionStorage),
      indexedDbNames: databases.map((database) => database.name ?? null),
    };
  }, MAX_STORAGE_KEYS);
}
