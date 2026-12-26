import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import type { Page, Request, Response } from "playwright";
import {
  MAX_OBSERVATION_RECEIVED_BYTES,
  MAX_THIRD_PARTY_REQUESTS,
  type PublicAuditV2BrowserThirdPartyRequest,
} from "./public-audit-v2-browser-observation-types.js";
import type { PrivacyBrowserRequestDecision } from "./privacy-browser-request-gate.js";
import { clarityAttemptedCategories } from "./public-audit-v2-clarity-payload.js";
import { documentedEndpointFromUrl, hasIdentifierParam, hostnameFromUrl } from "./public-audit-v2-browser-urls.js";
import { isChromiumHstsInternalRedirect } from "./public-audit-v2-network-response.js";

/**
 * Contador compartido de la observación. `discardedEntries` cuenta todo lo descartado (duplicados, hostnames inválidos,
 * peticiones bloqueadas por la puerta). `unreadEntries` cuenta solo las cookies y entradas de almacenamiento que no se
 * pudieron leer o representar: es la base de la completitud de la etapa de consentimiento (D4).
 */
export type DiscardCounter = { discardedEntries: number; unreadEntries: number };

/**
 * Aviso opcional por cada petición de tercero registrada, con su URL viva (solo en memoria). El receptor no debe
 * guardar la URL: la medición sin cookies extrae huellas y descarta la URL.
 */
export type TrackedRequestListener = (request: Request, entry: PublicAuditV2BrowserThirdPartyRequest) => void;

/** Aviso opcional por cada respuesta de una petición registrada. Solo recibe la respuesta viva; no la guarda. */
export type TrackedResponseListener = (response: Response, entry: PublicAuditV2BrowserThirdPartyRequest) => void;

/**
 * Tipos de Chromium que el conjunto publicable no tiene (`sendBeacon` y `<a ping>`, informes CSP, preflight CORS):
 * se publican como `other`. Cualquier otro tipo ajeno sigue fallando en el anotador.
 */
const TYPES_PUBLISHED_AS_OTHER = new Set(["ping", "cspviolationreport", "preflight"]);

/**
 * Registra peticiones de terceros (hostname distinto del auditado) con metadatos mínimos, y acumula los bytes
 * recibidos para el presupuesto. No bloquea ni modifica: el bloqueo lo hace la puerta de peticiones, que avisa con
 * `markBlocked`. Nunca guarda URLs ni valores.
 *
 * Un bloqueo por el método (`method_blocked`: POST y demás que el análisis no deja salir) se conserva como intento
 * (`blocked`, sin código de estado): la petición la generó la página, aunque no saliera a la red. Los bloqueos por
 * presupuesto o destino no se listan. Del envío a Microsoft Clarity se guardan además las categorías de su cuerpo.
 *
 * Limitación: si la portada redirige a otro host, las peticiones al host final se descartan al terminar la
 * navegación (`adoptFinalHostname`). Las cookies de ese host final no se atribuyen como primera parte: solo hay
 * falsos negativos, nunca acusaciones.
 */
export class ThirdPartyRequestTracker {
  private readonly items: PublicAuditV2BrowserThirdPartyRequest[] = [];
  private readonly byRequest = new Map<Request, PublicAuditV2BrowserThirdPartyRequest>();
  private readonly blockedRequests = new WeakSet<Request>();
  private readonly pendingByteCounts = new Set<Promise<void>>();
  private readonly ownHostnames: Set<string>;
  private receivedBytes = 0;
  private byteCountFailed = false;
  private paused = false;
  private readonly handlers = {
    request: (request: Request) => this.onRequest(request),
    response: (response: Response) => this.onResponse(response),
    requestfailed: (request: Request) => this.onRequestFailed(request),
    requestfinished: (request: Request) => this.onRequestFinished(request),
  };
  /** True cuando se superó un presupuesto (terceros o bytes); a partir de entonces no se registra nada más. */
  overflowed = false;

  constructor(
    private readonly requestedHostname: string,
    private readonly counter: DiscardCounter,
    private readonly onTrackedRequest?: TrackedRequestListener,
    private readonly onTrackedResponse?: TrackedResponseListener,
    /** Aviso con los bytes de cada petición contada. Lo usan las cargas auxiliares para su cupo propio. */
    private readonly onReceivedBytes?: (bytes: number) => void,
  ) {
    this.ownHostnames = new Set([requestedHostname]);
  }

  attach(page: Page): void {
    page.on("request", this.handlers.request);
    page.on("response", this.handlers.response);
    page.on("requestfailed", this.handlers.requestfailed);
    page.on("requestfinished", this.handlers.requestfinished);
  }

  /** Deja de escuchar la página. Las entradas ya registradas se conservan. */
  detach(page: Page): void {
    page.off("request", this.handlers.request);
    page.off("response", this.handlers.response);
    page.off("requestfailed", this.handlers.requestfailed);
    page.off("requestfinished", this.handlers.requestfinished);
  }

  /**
   * Suspende el registro de peticiones y de bloqueos: mientras dure, la página no añade entradas ni cuenta descartes, y
   * las peticiones que terminen en pausa no suman bytes al presupuesto principal (sus bytes van solo al cupo auxiliar
   * que las recibe). Se usa para cargas auxiliares (prueba «repetido») que no deben alterar la observación.
   */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  entries(): PublicAuditV2BrowserThirdPartyRequest[] {
    return [...this.items];
  }

  /** True si algún recuento de bytes no pudo leerse; la observación no puede afirmar el presupuesto. */
  get readFailed(): boolean {
    return this.byteCountFailed;
  }

  /**
   * Aviso de la puerta. Con `method_blocked` (o el envío a un destino documentado) la petición a un tercero queda como
   * intento; en otro caso se cuenta como descartada y, si ya estaba registrada, se retira. Vale en cualquier orden
   * respecto a `request`.
   */
  markBlocked(request: Request, reason: PrivacyBrowserRequestDecision["reason"]): void {
    if (this.blockedRequests.has(request)) return;
    this.blockedRequests.add(request);
    if (this.paused) return;
    if (this.keepBlockedAttempt(request, reason)) return;
    this.counter.discardedEntries += 1;
    const entry = this.byRequest.get(request);
    if (entry === undefined) return;
    this.byRequest.delete(request);
    this.items.splice(this.items.indexOf(entry), 1);
  }

  private keepBlockedAttempt(request: Request, reason: PrivacyBrowserRequestDecision["reason"]): boolean {
    const documented = documentedEndpointFromUrl(request.url()).documentedEndpoint !== undefined && request.method() === "POST";
    if (reason !== "method_blocked" && !documented) return false;
    const hostname = hostnameFromUrl(request.url());
    if (hostname === null || !isThirdPartyPrivacyHost(this.requestedHostname, hostname) || this.ownHostnames.has(hostname)) {
      return false;
    }
    const entry = this.byRequest.get(request) ?? this.add(request);
    if (entry === undefined) return false;
    entry.outcome = "blocked";
    if (!documented) return true;
    const attempted = clarityAttemptedCategories(request.postDataBuffer());
    if (attempted !== null) entry.attemptedCategories = attempted;
    return true;
  }

  /** True si la puerta bloqueó esa petición, también con el tracker en pausa. */
  wasBlocked(request: Request): boolean {
    return this.blockedRequests.has(request);
  }

  /** Espera a que terminen los recuentos de bytes pendientes antes de decidir el presupuesto. */
  async settleByteCounts(): Promise<void> {
    await Promise.all([...this.pendingByteCounts]);
  }

  /**
   * Trata el host final de la página principal como propio cuando difiere del solicitado. Las entradas ya
   * registradas para ese host se retiran y cuentan como descartadas.
   */
  adoptFinalHostname(pageUrl: string): void {
    const hostname = hostnameFromUrl(pageUrl);
    if (hostname === null || this.ownHostnames.has(hostname)) return;
    this.ownHostnames.add(hostname);
    for (const [request, entry] of this.byRequest) {
      if (entry.hostname === hostname) this.byRequest.delete(request);
    }
    const kept = this.items.filter((entry) => entry.hostname !== hostname);
    this.counter.discardedEntries += this.items.length - kept.length;
    this.items.splice(0, this.items.length, ...kept);
  }

  private onRequest(request: Request): void {
    if (this.paused || this.blockedRequests.has(request)) return;
    const entry = this.add(request);
    if (entry !== undefined) this.onTrackedRequest?.(request, entry);
  }

  private add(request: Request): PublicAuditV2BrowserThirdPartyRequest | undefined {
    if (this.overflowed) return;
    const hostname = hostnameFromUrl(request.url());
    if (hostname === null) {
      this.counter.discardedEntries += 1;
      return;
    }
    if (!isThirdPartyPrivacyHost(this.requestedHostname, hostname)) return;
    if (this.ownHostnames.has(hostname)) {
      this.counter.discardedEntries += 1;
      return;
    }
    if (this.items.length >= MAX_THIRD_PARTY_REQUESTS) {
      this.overflowed = true;
      return;
    }
    const entry: PublicAuditV2BrowserThirdPartyRequest = {
      hostname,
      resourceType: TYPES_PUBLISHED_AS_OTHER.has(request.resourceType()) ? "other" : request.resourceType(),
      statusCode: null,
      outcome: "pending",
      hasIdentifierParam: hasIdentifierParam(request.url()),
      ...documentedEndpointFromUrl(request.url()),
    };
    this.items.push(entry);
    this.byRequest.set(request, entry);
    return entry;
  }

  private onResponse(response: Response): void {
    const request = response.request();
    const entry = this.byRequest.get(request);
    if (!entry) return;
    if (isChromiumHstsInternalRedirect(response.headers())) {
      this.retractInternalHstsLeg(request, entry);
      return;
    }
    entry.statusCode = response.status();
    entry.outcome = "completed";
    this.onTrackedResponse?.(response, entry);
  }

  /**
   * Retira la pierna interna que Chromium genera por HSTS: no es una petición efectuada al proveedor, así que no se
   * lista ni se cuenta como descartada. La petición `https` que la sustituye llega como petición propia.
   */
  private retractInternalHstsLeg(request: Request, entry: PublicAuditV2BrowserThirdPartyRequest): void {
    this.byRequest.delete(request);
    this.items.splice(this.items.indexOf(entry), 1);
  }

  private onRequestFailed(request: Request): void {
    const entry = this.byRequest.get(request);
    if (!entry || this.blockedRequests.has(request)) return;
    entry.outcome = "failed";
  }

  /**
   * Suma cabeceras y cuerpo recibidos de cada petición terminada; si se supera el presupuesto, se marca. Una petición que
   * termina con el tracker en pausa (carga auxiliar) no suma nada aquí: el contador principal no cambia.
   */
  private onRequestFinished(request: Request): void {
    if (this.blockedRequests.has(request)) return;
    const counted = !this.paused;
    const pending: Promise<void> = request
      .sizes()
      .then(
        (sizes) => {
          if (!counted) return;
          const bytes = sizes.responseBodySize + sizes.responseHeadersSize;
          this.receivedBytes += bytes;
          this.onReceivedBytes?.(bytes);
          if (this.receivedBytes > MAX_OBSERVATION_RECEIVED_BYTES) this.overflowed = true;
        },
        () => {
          if (counted) this.byteCountFailed = true;
        },
      )
      .finally(() => {
        this.pendingByteCounts.delete(pending);
      });
    this.pendingByteCounts.add(pending);
  }
}
