import type { Page, Request, Response } from "playwright";
import { MAX_THIRD_PARTY_REQUESTS, type PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { hasIdentifierParam, hostnameFromUrl } from "./public-audit-v2-browser-urls.js";

/** Contador compartido de entradas descartadas por la observación. */
export type DiscardCounter = { discardedEntries: number };

/**
 * Registra peticiones de terceros (hostname distinto del auditado) con metadatos mínimos.
 * Solo observa: no bloquea, no modifica y no guarda URLs ni valores.
 *
 * Limitación: si la portada redirige a otro host, las peticiones al host final se descartan al terminar la
 * navegación (`adoptFinalHostname`). Las cookies de ese host final no se atribuyen como primera parte: solo hay
 * falsos negativos, nunca acusaciones.
 */
export class ThirdPartyRequestTracker {
  private readonly items: PublicAuditV2BrowserThirdPartyRequest[] = [];
  private readonly byRequest = new Map<Request, PublicAuditV2BrowserThirdPartyRequest>();
  private readonly ownHostnames: Set<string>;
  /** True cuando se superó el límite; a partir de entonces no se registra nada más. */
  overflowed = false;

  constructor(
    private readonly requestedHostname: string,
    private readonly counter: DiscardCounter,
  ) {
    this.ownHostnames = new Set([requestedHostname]);
  }

  attach(page: Page): void {
    page.on("request", (request) => this.onRequest(request));
    page.on("response", (response) => this.onResponse(response));
    page.on("requestfailed", (request) => this.onRequestFailed(request));
  }

  entries(): PublicAuditV2BrowserThirdPartyRequest[] {
    return [...this.items];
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
    if (this.overflowed) return;
    const hostname = hostnameFromUrl(request.url());
    if (hostname === null) {
      this.counter.discardedEntries += 1;
      return;
    }
    if (hostname === this.requestedHostname) return;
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
      resourceType: request.resourceType(),
      statusCode: null,
      outcome: "pending",
      hasIdentifierParam: hasIdentifierParam(request.url()),
    };
    this.items.push(entry);
    this.byRequest.set(request, entry);
  }

  private onResponse(response: Response): void {
    const entry = this.byRequest.get(response.request());
    if (!entry) return;
    entry.statusCode = response.status();
    entry.outcome = "completed";
  }

  private onRequestFailed(request: Request): void {
    const entry = this.byRequest.get(request);
    if (!entry) return;
    entry.outcome = "failed";
  }
}
