import { chromium, type Browser, type BrowserContext, type Cookie, type Frame, type Page } from "playwright";
import { isThirdPartyPrivacyHost, normalizeHostname } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";
import {
  MAX_COOKIES,
  MAX_OBSERVATION_DURATION_MS,
  MAX_OBSERVATION_REQUESTS,
  MAX_STORAGE_KEYS,
  type PublicAuditV2BrowserCookie,
  type PublicAuditV2BrowserFailureCode,
  type PublicAuditV2BrowserObservation,
  type PublicAuditV2BrowserWebStorageEntry,
} from "./public-audit-v2-browser-observation-types.js";
import { type DiscardCounter, ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";
import { parseObservationProxyUrl } from "./public-audit-v2-browser-proxy.js";
import { hostnameFromUrl, isHttpUrl, parseHttpTarget } from "./public-audit-v2-browser-urls.js";

export { hasIdentifierParam, IDENTIFIER_PARAM_NAMES } from "./public-audit-v2-browser-urls.js";

/** Tiempo total de la observación; coincide con `PRIVACY_BROWSER_BUDGET.durationMs` de core. */
export const DEFAULT_OBSERVATION_TIMEOUT_MS = MAX_OBSERVATION_DURATION_MS;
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
  /** Proxy de egreso obligatorio: único camino de salida del navegador. */
  proxy: { server: string; bypass: string };
};

/** Contrato de lanzamiento inyectable; por defecto usa Playwright Chromium. */
export type BrowserLauncher = (options: BrowserLaunchOptions) => Promise<Browser>;

export type ObservePublicAuditV2BeforeChoiceOptions = {
  targetUrl: string;
  /** URL `http://` del proxy de egreso. Obligatoria: sin proxy válido no se lanza ningún navegador. */
  proxyUrl: string;
  signal: AbortSignal;
  launcher?: BrowserLauncher;
  /** Tiempo total de la observación. Se limita a `MAX_OBSERVATION_DURATION_MS`. */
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

/** Motivo interno de parada que decide el código de fallo cuando la observación se interrumpe. */
type StopReason = { deadlineExceeded: boolean; budgetExceeded: boolean };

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
  const proxyServer = parseObservationProxyUrl(options.proxyUrl);
  if (proxyServer === null) return failedObservation("invalid_proxy", requestedHostname, 0, now);
  const counter: DiscardCounter = { discardedEntries: 0 };
  if (options.signal.aborted) return failedObservation("observation_aborted", requestedHostname, 0, now);

  const timeoutMs = Math.min(options.timeoutMs ?? DEFAULT_OBSERVATION_TIMEOUT_MS, MAX_OBSERVATION_DURATION_MS);
  const settleMs = options.settleMs ?? DEFAULT_OBSERVATION_SETTLE_MS;
  const launcher = options.launcher ?? defaultLauncher;
  // Parada interna: se dispara con la señal externa, con el tiempo total o con el presupuesto de peticiones.
  const stop = new AbortController();
  const stopReason: StopReason = { deadlineExceeded: false, budgetExceeded: false };
  const forwardExternalAbort = (): void => stop.abort();
  options.signal.addEventListener("abort", forwardExternalAbort, { once: true });
  const deadline = setTimeout(() => {
    stopReason.deadlineExceeded = true;
    stop.abort();
  }, timeoutMs);
  const gate = new PrivacyBrowserRequestGate({
    requestedHostname,
    isThirdPartyHost: isThirdPartyPrivacyHost,
    maxRequests: MAX_OBSERVATION_REQUESTS,
  });
  const ledger: PrivacyBrowserRequestLedger = {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set(),
    signalHosts: new Set(),
    overflow: false,
  };
  const tracker = new ThirdPartyRequestTracker(requestedHostname, counter);
  const session = new BrowserSession();
  const onStop = (): void => {
    void session.close();
  };
  stop.signal.addEventListener("abort", onStop, { once: true });
  let stage: Stage = "setup";
  try {
    const browser = await launcher(buildLaunchOptions(proxyServer, timeoutMs));
    session.attachBrowser(browser);
    throwIfAborted(stop.signal);
    const context = await browser.newContext(CONTEXT_OPTIONS);
    session.attachContext(context);
    throwIfAborted(stop.signal);
    await installRequestGate(context, gate, ledger, (request) => {
      tracker.markBlocked(request);
      if (gate.hasExceededBudget()) {
        stopReason.budgetExceeded = true;
        stop.abort();
      }
    });
    const page = await context.newPage();
    throwIfAborted(stop.signal);
    closeNewPagesExcept(context, page);
    tracker.attach(page);
    stage = "navigate";
    await page.goto(href, { waitUntil: "load", timeout: timeoutMs });
    throwIfAborted(stop.signal);
    stage = "observe";
    tracker.adoptFinalHostname(page.url());
    await delay(settleMs, stop.signal);
    await tracker.settleByteCounts();
    const cookies = projectCookies(await context.cookies(), counter);
    throwIfAborted(stop.signal);
    const webStorage = await readWebStorage(page, counter);
    if (stopReason.budgetExceeded || tracker.overflowed) throw new BrowserObservationError("request_budget_exceeded");
    if (tracker.readFailed) throw new BrowserObservationError("observation_read_failed");
    throwIfAborted(stop.signal);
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
    return failedObservation(classifyFailure(error, stage, stopReason, options.signal), requestedHostname, counter.discardedEntries, now);
  } finally {
    clearTimeout(deadline);
    options.signal.removeEventListener("abort", forwardExternalAbort);
    stop.signal.removeEventListener("abort", onStop);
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

/** El motivo de parada tiene prioridad: el error que provoca el cierre no decide el código. */
function classifyFailure(
  error: unknown,
  stage: Stage,
  stopReason: StopReason,
  externalSignal: AbortSignal,
): PublicAuditV2BrowserFailureCode {
  if (stopReason.budgetExceeded) return "request_budget_exceeded";
  if (stopReason.deadlineExceeded) return "navigation_timeout";
  if (externalSignal.aborted) return "observation_aborted";
  if (error instanceof BrowserObservationError) return error.failureCode;
  if (stage === "setup") return "browser_launch_failed";
  if (stage === "navigate") return isTimeoutError(error) ? "navigation_timeout" : "navigation_failed";
  return "observation_read_failed";
}

function isTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.name === "TimeoutError";
}

function buildLaunchOptions(proxyServer: string, timeoutMs: number): BrowserLaunchOptions {
  return {
    headless: true,
    args: [...LAUNCH_ARGS],
    timeout: timeoutMs,
    proxy: { server: proxyServer, bypass: "<-loopback>" },
  };
}

/** Espera `ms` o rechaza si la señal se aborta; el rechazo se clasifica por el motivo de parada. */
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
