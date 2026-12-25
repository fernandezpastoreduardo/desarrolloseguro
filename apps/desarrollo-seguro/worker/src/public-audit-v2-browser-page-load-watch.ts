import type { Page, Request } from "playwright";
import { browserNetworkFailureCauseOf, type BrowserNetworkFailureCause } from "./public-audit-browser-network-failure.js";

/** Resultado de esperar el evento `load`: llegó, o no llegó dentro del plazo de navegación. */
export type PageLoadOutcome = "loaded" | "load_timeout" | "document_failed";
/** Resultado del reposo de red tras `load`: la ventana se completó, o se agotó el plazo máximo. */
export type QuietOutcome = "complete" | "incomplete";

export type PageLoadWatchOptions = {
  /**
   * Presupuesto total que queda para la observación, desde que se crea el vigilante. Si se agota antes de `load`, el
   * resultado es `load_timeout`; si se agota durante el reposo, el reposo termina como `incomplete`.
   */
  budgetMs: number;
  /** Ventana continua sin peticiones abiertas, a partir de `load`, que da la red por calmada. */
  quietWindowMs: number;
  /** Plazo máximo, desde `load`, para que la ventana de reposo se complete. */
  quietMaxWaitMs: number;
  /** Señal interna de parada: rechaza las esperas pendientes. */
  signal: AbortSignal;
};

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (reason: Error) => void };

function createDeferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason: Error) => void = () => undefined;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  // Una espera que nadie consume no debe convertirse en un rechazo no controlado.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
}

/**
 * Vigila la carga de la página auditada: el evento `load` y la ventana de reposo de red posterior.
 *
 * Una petición está abierta desde `request` hasta `requestfinished` o `requestfailed`. La ventana de reposo empieza en
 * `load` si no hay peticiones abiertas, o al cerrarse la última; cada petición nueva la reinicia. Solo usa eventos de
 * red y de página: no lee `document.readyState` ni el contenido visible. Las peticiones que se abren después de la
 * ventana no se miden.
 */
export class PageLoadWatch {
  private readonly openRequests = new Set<Request>();
  private readonly openedAt = new Map<Request, number>();
  private readonly loadDeferred = createDeferred<PageLoadOutcome>();
  private readonly quietDeferred = createDeferred<QuietOutcome>();
  private loaded = false;
  private budgetTimer: ReturnType<typeof setTimeout> | undefined;
  private quietWindowTimer: ReturnType<typeof setTimeout> | undefined;
  private quietMaxTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly onAbort = (): void => {
    this.clearTimers();
    const reason = new Error("observation_aborted");
    this.loadDeferred.reject(reason);
    this.quietDeferred.reject(reason);
  };

  private document: Request | undefined;
  private documentCause: BrowserNetworkFailureCause | null = null;
  private readonly failedRequests = new Set<Request>();

  constructor(private readonly options: PageLoadWatchOptions) {
    this.budgetTimer = setTimeout(() => this.expireBudget(), options.budgetMs);
    if (options.signal.aborted) {
      this.onAbort();
    } else {
      options.signal.addEventListener("abort", this.onAbort, { once: true });
    }
  }

  /** Causa `net::` cerrada del corte del documento principal; `null` si no se cortó o no la declaró. */
  get documentFailureCause(): BrowserNetworkFailureCause | null {
    return this.documentCause;
  }

  attach(page: Page): void {
    page.on("request", (request) => this.onOpened(request));
    page.on("requestfinished", (request) => this.onClosed(request));
    page.on("requestfailed", (request) => this.onFailed(request));
    page.on("load", () => this.onLoad());
  }

  /** Peticiones abiertas ahora mismo en la página. Solo un recuento. */
  get pendingRequestCount(): number {
    return this.openRequests.size;
  }

  /** Documento principal de la navegación: si falla tras la respuesta, `load` no llegará y no se espera más. */
  expectDocument(request: Request): void {
    this.document = request;
    this.checkDocument();
  }

  /** Diagnóstico interno de lo que seguía abierto: solo host, tipo de recurso y antigüedad; nunca URL ni valores. */
  pendingSummary(): { hostname: string; resourceType: string; ageMs: number }[] {
    const now = Date.now();
    return [...this.openRequests].map((request) => {
      const hostname = ((): string => { try { return new URL(request.url()).hostname; } catch { return ""; } })();
      return { hostname, resourceType: request.resourceType(), ageMs: now - (this.openedAt.get(request) ?? now) };
    });
  }

  waitForLoad(): Promise<PageLoadOutcome> {
    return this.loadDeferred.promise;
  }

  /** Solo tiene sentido tras `loaded`: sin `load` la ventana nunca empieza. */
  waitForQuiet(): Promise<QuietOutcome> {
    return this.quietDeferred.promise;
  }

  /**
   * Da la página por cargada sin esperar `load`: para una acción que no navega (p. ej. un banner que se cierra en la
   * propia página). La ventana de reposo arranca en este instante. Sin efecto si `load` ya llegó.
   */
  markLoaded(): void {
    this.onLoad();
  }

  dispose(): void {
    this.clearTimers();
    this.options.signal.removeEventListener("abort", this.onAbort);
  }

  private onLoad(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.loadDeferred.resolve("loaded");
    this.quietMaxTimer = setTimeout(() => this.settleQuiet("incomplete"), this.options.quietMaxWaitMs);
    this.scheduleQuietWindow();
  }

  private onOpened(request: Request): void {
    this.openRequests.add(request);
    this.openedAt.set(request, Date.now());
    this.cancelQuietWindow();
  }

  private onFailed(request: Request): void {
    this.failedRequests.add(request);
    this.onClosed(request);
    this.checkDocument();
  }

  /** `ERR_ABORTED` es una navegación sustituida por otra de la propia página, no un corte. */
  private checkDocument(): void {
    const document = this.document;
    if (this.loaded || document === undefined || !this.failedRequests.has(document)) return;
    const errorText = document.failure()?.errorText;
    if (errorText === "net::ERR_ABORTED") return;
    this.documentCause = browserNetworkFailureCauseOf(errorText);
    this.clearTimers();
    this.loadDeferred.resolve("document_failed");
  }

  private onClosed(request: Request): void {
    this.openedAt.delete(request);
    if (this.openRequests.delete(request)) this.scheduleQuietWindow();
  }

  private scheduleQuietWindow(): void {
    if (!this.loaded || this.openRequests.size > 0) return;
    this.cancelQuietWindow();
    this.quietWindowTimer = setTimeout(() => this.settleQuiet("complete"), this.options.quietWindowMs);
  }

  private cancelQuietWindow(): void {
    clearTimeout(this.quietWindowTimer);
    this.quietWindowTimer = undefined;
  }

  /** Agotado el presupuesto: sin `load` la carga no llegó a tiempo; con `load`, el reposo queda incompleto. */
  private expireBudget(): void {
    if (this.loaded) {
      this.settleQuiet("incomplete");
    } else {
      this.clearTimers();
      this.loadDeferred.resolve("load_timeout");
    }
  }

  private settleQuiet(outcome: QuietOutcome): void {
    this.clearTimers();
    this.quietDeferred.resolve(outcome);
  }

  private clearTimers(): void {
    clearTimeout(this.budgetTimer);
    clearTimeout(this.quietWindowTimer);
    clearTimeout(this.quietMaxTimer);
  }
}
