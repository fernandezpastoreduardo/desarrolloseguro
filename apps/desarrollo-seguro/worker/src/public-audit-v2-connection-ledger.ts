/**
 * Registra cada petición hecha o intentada antes de elegir, propia o de tercero, también las que la puerta bloquea. Las
 * URL y los cuerpos viven en memoria hasta `snapshot`, que solo devuelve categorías.
 */
import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import type {
  PublicAuditBeforeChoiceConnectionRowV1,
  PublicAuditBeforeChoiceConnectionsV1,
} from "@desarrolloseguro/core/public-audit-before-choice-connections-v1";
import type { Page, Request } from "playwright";
import { hostnameFromUrl } from "./public-audit-v2-browser-urls.js";
import { readRequestContent } from "./public-audit-v2-request-content.js";

export const MAX_CONNECTION_ROWS = 200;
const MAX_TRACKED_REQUESTS = 2_000;

type Tracked = { outcome: PublicAuditBeforeChoiceConnectionRowV1["outcome"]; cookie: Promise<string | null> | null };

const RECAPTCHA_URL = /^https:\/\/(?:www\.)?(?:google\.com|recaptcha\.net|gstatic\.com)\/recaptcha\//u;

export class BeforeChoiceConnectionLedger {
  private readonly requests = new Map<Request, Tracked>();
  private readonly blocked = new WeakSet<Request>();
  private paused = false;
  private truncated = false;

  constructor(private readonly siteHostname: string) {}

  attach(page: Page): void {
    page.on("request", (request) => { this.track(request); });
    page.on("requestfailed", (request) => this.settle(request, "failed"));
    page.on("requestfinished", (request) => this.settle(request, "completed"));
  }

  /** Cargas auxiliares: no forman parte de la observación. */
  pause(): void {
    this.paused = true;
  }

  resume(): void {
    this.paused = false;
  }

  markBlocked(request: Request): void {
    if (this.paused) return;
    this.blocked.add(request);
    const tracked = this.track(request);
    if (tracked !== undefined) tracked.outcome = "blocked";
  }

  /** El script de reCAPTCHA llegó a cargarse (la ruta se mira en memoria y no sale de aquí). */
  recaptchaLoaded(): boolean {
    return [...this.requests].some(([request, { outcome }]) => outcome === "completed" &&
      RECAPTCHA_URL.test(request.url()));
  }

  async snapshot(
    storedValues: ReadonlySet<string>,
    measurementValues?: ReadonlyMap<string, "analytics" | "advertising">,
  ): Promise<PublicAuditBeforeChoiceConnectionsV1> {
    const rows = new Map<string, PublicAuditBeforeChoiceConnectionRowV1>();
    let truncated = this.truncated;
    for (const [request, tracked] of this.requests) {
      const hostname = hostnameFromUrl(request.url());
      if (hostname === null) continue;
      const headers = request.headers();
      const content = readRequestContent({
        url: request.url(), method: request.method(), body: request.postDataBuffer(),
        contentType: headers["content-type"] ?? null, contentEncoding: headers["content-encoding"] ?? null,
        cookieHeader: await tracked.cookie, storedValues,
        ...(measurementValues === undefined ? {} : { measurementValues }),
      });
      const row = {
        hostname, party: isThirdPartyPrivacyHost(this.siteHostname, hostname) ? "third" as const : "own" as const,
        method: request.method().toUpperCase(), resourceType: request.resourceType(), outcome: tracked.outcome, ...content,
        ...(RECAPTCHA_URL.test(request.url()) ? { service: "recaptcha" as const } : {}),
      };
      const key = JSON.stringify(row);
      const previous = rows.get(key);
      if (previous === undefined && rows.size >= MAX_CONNECTION_ROWS) truncated = true;
      else rows.set(key, { ...row, requests: (previous?.requests ?? 0) + 1 });
    }
    return { version: 1, rows: [...rows.values()], ...(truncated ? { truncated: true as const } : {}) };
  }

  private track(request: Request): Tracked | undefined {
    if (this.paused) return undefined;
    const known = this.requests.get(request);
    if (known !== undefined) return known;
    if (this.requests.size >= MAX_TRACKED_REQUESTS) {
      this.truncated = true;
      return undefined;
    }
    const tracked: Tracked = { outcome: this.blocked.has(request) ? "blocked" : "pending", cookie: null };
    this.requests.set(request, tracked);
    return tracked;
  }

  private settle(request: Request, outcome: "completed" | "failed"): void {
    const tracked = this.requests.get(request);
    if (tracked === undefined || tracked.outcome === "blocked") return;
    tracked.outcome = outcome;
    // Sin cabeceras (página ya cerrada) no hay cookie que leer: la fila se clasifica por lo demás.
    if (outcome === "completed") {
      tracked.cookie = request.allHeaders().then((headers) => headers.cookie ?? null, () => null);
    }
  }
}
