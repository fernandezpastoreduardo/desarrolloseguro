import { chromium, type Browser, type BrowserContext, type Cookie, type Frame, type Page } from "playwright";
import { normalizeHostname } from "@desarrolloseguro/core";
import {
  MAX_COOKIES,
  MAX_STORAGE_KEYS,
  type PublicAuditV2BrowserCookie,
  type PublicAuditV2BrowserFailureCode,
  type PublicAuditV2BrowserObservation,
  type PublicAuditV2BrowserWebStorageEntry,
} from "./public-audit-v2-browser-observation-types.js";
import { type DiscardCounter, ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { hostnameFromUrl, isHttpUrl, parseHttpTarget } from "./public-audit-v2-browser-urls.js";

export { hasIdentifierParam, IDENTIFIER_PARAM_NAMES } from "./public-audit-v2-browser-urls.js";

export const DEFAULT_OBSERVATION_TIMEOUT_MS = 30_000;
export const DEFAULT_OBSERVATION_SETTLE_MS = 2_000;

const LAUNCH_ARGS = [
  "--disable-background-networking",
  "--disable-component-update",
  "--disable-sync",
  "--no-first-run",
  "--disable-dev-shm-usage",
];

/** Contexto sin descargas ni service workers: la observación no persiste ni ejecuta código de fondo. */
const CONTEXT_OPTIONS = { acceptDownloads: false, serviceWorkers: "block" } as const;

export type BrowserLaunchOptions = {
  headless: true;
  args: string[];
  /** Tiempo máximo del lanzamiento del navegador, en milisegundos. */
  timeout: number;
  proxy?: { server: string; bypass: string };
};

/** Contrato de lanzamiento inyectable; por defecto usa Playwright Chromium. */
export type BrowserLauncher = (options: BrowserLaunchOptions) => Promise<Browser>;

export type ObservePublicAuditV2BeforeChoiceOptions = {
  targetUrl: string;
  signal: AbortSignal;
  launcher?: BrowserLauncher;
  proxyUrl?: string;
  timeoutMs?: number;
  settleMs?: number;
  now?: () => Date;
};

/** Error interno con código cerrado; nunca sale del módulo. */
class BrowserObservationError extends Error {
  constructor(readonly failureCode: PublicAuditV2BrowserFailureCode) {
    super(failureCode);
  }
}

type Stage = "setup" | "navigate" | "observe";

const defaultLauncher: BrowserLauncher = (options) => chromium.launch(options);

/**
 * Observa la portada en un contexto nuevo, sin interactuar con ningún elemento.
 * Nunca lanza excepciones: devuelve status "failed" con un failureCode cerrado.
 */
export async function observePublicAuditV2BeforeChoice(
  options: ObservePublicAuditV2BeforeChoiceOptions,
): Promise<PublicAuditV2BrowserObservation> {
  const now = options.now ?? (() => new Date());
  const target = parseHttpTarget(options.targetUrl);
  if (target === null) return failedObservation("invalid_target", "", 0, now);
  const { hostname: requestedHostname, href } = target;
  const counter: DiscardCounter = { discardedEntries: 0 };
  if (options.signal.aborted) return failedObservation("observation_aborted", requestedHostname, 0, now);

  const timeoutMs = options.timeoutMs ?? DEFAULT_OBSERVATION_TIMEOUT_MS;
  const settleMs = options.settleMs ?? DEFAULT_OBSERVATION_SETTLE_MS;
  const launcher = options.launcher ?? defaultLauncher;
  const tracker = new ThirdPartyRequestTracker(requestedHostname, counter);
  const session = new BrowserSession();
  const onAbort = (): void => {
    void session.close();
  };
  options.signal.addEventListener("abort", onAbort, { once: true });
  let stage: Stage = "setup";
  try {
    const browser = await launcher(buildLaunchOptions(options.proxyUrl, timeoutMs));
    session.attachBrowser(browser);
    throwIfAborted(options.signal);
    const context = await browser.newContext(CONTEXT_OPTIONS);
    session.attachContext(context);
    throwIfAborted(options.signal);
    const page = await context.newPage();
    throwIfAborted(options.signal);
    closeNewPagesExcept(context, page);
    tracker.attach(page);
    stage = "navigate";
    await page.goto(href, { waitUntil: "load", timeout: timeoutMs });
    throwIfAborted(options.signal);
    stage = "observe";
    tracker.adoptFinalHostname(page.url());
    await delay(settleMs, options.signal);
    const cookies = projectCookies(await context.cookies(), counter);
    throwIfAborted(options.signal);
    const webStorage = await readWebStorage(page, counter);
    if (tracker.overflowed) throw new BrowserObservationError("request_budget_exceeded");
    throwIfAborted(options.signal);
    return {
      status: "observed",
      failureCode: null,
      requestedHostname,
      observedAt: now().toISOString(),
      cookies,
      webStorage,
      thirdPartyRequests: tracker.entries(),
      discardedEntries: counter.discardedEntries,
    };
  } catch (error) {
    return failedObservation(classifyFailure(error, stage, options.signal), requestedHostname, counter.discardedEntries, now);
  } finally {
    options.signal.removeEventListener("abort", onAbort);
    await session.close();
  }
}

/**
 * Posee el navegador y el contexto para cerrarlos una sola vez, en cualquier momento del ciclo.
 * Cerrar extrae las referencias: un cierre posterior no hace nada, y un navegador devuelto tras una
 * señal abortada se cierra en el `finally` de la observación.
 */
class BrowserSession {
  private browser: Browser | undefined;
  private context: BrowserContext | undefined;

  attachBrowser(browser: Browser): void {
    this.browser = browser;
  }

  attachContext(context: BrowserContext): void {
    this.context = context;
  }

  async close(): Promise<void> {
    const { context, browser } = this;
    this.context = undefined;
    this.browser = undefined;
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new BrowserObservationError("observation_aborted");
}

/** Cierra cualquier página del contexto que no sea la auditada (popups y ventanas abiertas por la portada). */
function closeNewPagesExcept(context: BrowserContext, auditedPage: Page): void {
  context.on("page", (popup) => {
    if (popup !== auditedPage) void popup.close().catch(() => undefined);
  });
}

function failedObservation(
  failureCode: PublicAuditV2BrowserFailureCode,
  requestedHostname: string,
  discardedEntries: number,
  now: () => Date,
): PublicAuditV2BrowserObservation {
  return {
    status: "failed",
    failureCode,
    requestedHostname,
    observedAt: now().toISOString(),
    cookies: [],
    webStorage: [],
    thirdPartyRequests: [],
    discardedEntries,
  };
}

function classifyFailure(error: unknown, stage: Stage, signal: AbortSignal): PublicAuditV2BrowserFailureCode {
  if (signal.aborted) return "observation_aborted";
  if (error instanceof BrowserObservationError) return error.failureCode;
  if (stage === "setup") return "browser_launch_failed";
  if (stage === "navigate") return isTimeoutError(error) ? "navigation_timeout" : "navigation_failed";
  return "observation_read_failed";
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

function buildLaunchOptions(proxyUrl: string | undefined, timeoutMs: number): BrowserLaunchOptions {
  const base: BrowserLaunchOptions = { headless: true, args: [...LAUNCH_ARGS], timeout: timeoutMs };
  if (proxyUrl === undefined) return base;
  if (!proxyUrl.startsWith("http://")) throw new Error("proxy_url_invalid");
  return { ...base, proxy: { server: proxyUrl, bypass: "<-loopback>" } };
}

/** Espera `ms` o rechaza si la señal se aborta; el rechazo se clasifica como observation_aborted. */
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("observation_aborted"));
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(new Error("observation_aborted"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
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
function projectCookies(cookies: readonly Cookie[], counter: DiscardCounter): PublicAuditV2BrowserCookie[] {
  const items: PublicAuditV2BrowserCookie[] = [];
  const identities = new Set<string>();
  for (const cookie of cookies) {
    const hostname = hostnameOrNull(cookie.domain.replace(/^\./u, ""));
    if (hostname === null) {
      counter.discardedEntries += 1;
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
async function readWebStorage(page: Page, counter: DiscardCounter): Promise<PublicAuditV2BrowserWebStorageEntry[]> {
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
      continue;
    }
    let names: StorageNames;
    try {
      names = await readFrameStorageNames(frame);
    } catch {
      counter.discardedEntries += 1;
      continue;
    }
    for (const keyName of names.localKeys) push("local_storage", keyName, hostname);
    for (const keyName of names.sessionKeys) push("session_storage", keyName, hostname);
    for (const keyName of names.indexedDbNames) {
      if (keyName === null || keyName.length === 0) {
        counter.discardedEntries += 1;
        continue;
      }
      push("indexed_db", keyName, hostname);
    }
  }
  return entries;
}

async function readFrameStorageNames(frame: Frame): Promise<StorageNames> {
  return frame.evaluate(async () => {
    if (typeof indexedDB.databases !== "function") throw new Error("indexeddb_databases_unsupported");
    const databases = await indexedDB.databases();
    return {
      localKeys: Object.keys(localStorage),
      sessionKeys: Object.keys(sessionStorage),
      indexedDbNames: databases.map((database) => database.name ?? null),
    };
  });
}
