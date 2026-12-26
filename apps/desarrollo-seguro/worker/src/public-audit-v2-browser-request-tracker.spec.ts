import { EventEmitter } from "node:events";
import type { Page, Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { type DiscardCounter, ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";

/*
 * Registro de terceros con páginas falsas: los eventos de red se emiten a mano. Cubre la pierna interna de Chromium por
 * HSTS (no es una petición efectuada) y que las redirecciones de red normales siguen registrándose.
 */

const HOST = "scan-fixture.example.net";
const PROVIDER_HTTP = "http://static.hotjar.com/collect?uid=ds-cid-1";
const PROVIDER_HTTPS = "https://static.hotjar.com/collect?uid=ds-cid-1";
const HSTS_HEADERS = { "non-authoritative-reason": "HSTS" };

class FakePage extends EventEmitter {}

function fakeRequest(url: string): Request {
  return {
    url: () => url,
    resourceType: () => "image",
    sizes: async () => ({ responseBodySize: 0, responseHeadersSize: 0 }),
  } as unknown as Request;
}

function fakeResponse(request: Request, status: number, headers: Record<string, string> = {}): Response {
  return { status: () => status, headers: () => headers, request: () => request } as unknown as Response;
}

function setup() {
  const page = new FakePage();
  const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
  const onTrackedResponse = vi.fn();
  const tracker = new ThirdPartyRequestTracker(HOST, counter, undefined, onTrackedResponse);
  tracker.attach(page as unknown as Page);
  return { page, counter, tracker, onTrackedResponse };
}

/** Emite el ciclo de una petición: `request`, luego `response` y, si procede, `requestfinished`. */
function emitExchange(page: EventEmitter, url: string, status: number, headers: Record<string, string> = {}): Request {
  const request = fakeRequest(url);
  page.emit("request", request);
  page.emit("response", fakeResponse(request, status, headers));
  page.emit("requestfinished", request);
  return request;
}

describe("ThirdPartyRequestTracker: redirección interna de Chromium por HSTS", () => {
  it("does not list the internal HSTS 307 leg nor count it as discarded", () => {
    const { page, counter, tracker, onTrackedResponse } = setup();

    emitExchange(page, PROVIDER_HTTP, 307, HSTS_HEADERS);

    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(0);
    expect(onTrackedResponse).not.toHaveBeenCalled();
  });

  it("lists the https request that replaces the internal leg as a completed request", () => {
    const { page, tracker } = setup();

    emitExchange(page, PROVIDER_HTTP, 307, HSTS_HEADERS);
    emitExchange(page, PROVIDER_HTTPS, 200);

    expect(tracker.entries()).toEqual([
      { hostname: "static.hotjar.com", resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ]);
  });

  it("keeps the https leg pending when it has no response yet, and failed when it fails", () => {
    const { page, tracker } = setup();

    const http = fakeRequest(PROVIDER_HTTP);
    page.emit("request", http);
    page.emit("response", fakeResponse(http, 307, HSTS_HEADERS));
    const https = fakeRequest(PROVIDER_HTTPS);
    page.emit("request", https);
    expect(tracker.entries().map((entry) => entry.outcome)).toEqual(["pending"]);

    page.emit("requestfailed", https);
    expect(tracker.entries().map((entry) => entry.outcome)).toEqual(["failed"]);
  });
});

describe("ThirdPartyRequestTracker: redirecciones de red normales", () => {
  it.each([
    ["301", 301],
    ["302", 302],
  ])("keeps listing a real %s redirect as completed with its status", (_label, status) => {
    const { page, counter, tracker } = setup();

    emitExchange(page, PROVIDER_HTTPS, status, { location: "https://static.hotjar.com/other" });

    expect(tracker.entries()).toEqual([
      { hostname: "static.hotjar.com", resourceType: "image", statusCode: status, outcome: "completed", hasIdentifierParam: true },
    ]);
    expect(counter.discardedEntries).toBe(0);
  });

  it("keeps listing a 307 without the HSTS reason as a real redirect", () => {
    const { page, tracker } = setup();

    emitExchange(page, PROVIDER_HTTPS, 307, { location: "https://static.hotjar.com/other" });

    expect(tracker.entries().map((entry) => [entry.statusCode, entry.outcome])).toEqual([[307, "completed"]]);
  });

  it("keeps listing a real 200 response and calls the response listener for it", () => {
    const { page, tracker, onTrackedResponse } = setup();

    emitExchange(page, PROVIDER_HTTPS, 200);

    const entry: PublicAuditV2BrowserThirdPartyRequest = tracker.entries()[0]!;
    expect(entry.outcome).toBe("completed");
    expect(onTrackedResponse).toHaveBeenCalledTimes(1);
    expect(onTrackedResponse.mock.calls[0]![1]).toEqual(entry);
  });
});

/** Petición terminada con bytes declarados: solo importa para el recuento de bytes. */
function fakeSizedRequest(url: string, bytes: number): Request {
  return {
    url: () => url,
    resourceType: () => "fetch",
    sizes: async () => ({ responseBodySize: bytes, responseHeadersSize: 0 }),
  } as unknown as Request;
}

describe("ThirdPartyRequestTracker: bytes de cargas auxiliares", () => {
  it("does not add the bytes of a request finished while paused to the main budget", async () => {
    const { page, tracker } = setup();
    tracker.pause();
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/big.bin", 64 * 1024 * 1024 + 1));
    await tracker.settleByteCounts();
    tracker.resume();

    expect(tracker.overflowed).toBe(false);
    expect(tracker.readFailed).toBe(false);
  });

  it("keeps counting bytes of requests finished after resume", async () => {
    const { page, tracker } = setup();
    tracker.pause();
    tracker.resume();
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/big.bin", 64 * 1024 * 1024 + 1));
    await tracker.settleByteCounts();

    expect(tracker.overflowed).toBe(true);
  });

  it("reports the bytes of a counted request to the auxiliary sink, and none of a paused one", async () => {
    const page = new FakePage();
    const sink = vi.fn();
    const tracker = new ThirdPartyRequestTracker(HOST, { discardedEntries: 0, unreadEntries: 0 }, undefined, undefined, sink);
    tracker.attach(page as unknown as Page);
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/a.js", 120));
    tracker.pause();
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/b.js", 500));
    await tracker.settleByteCounts();

    expect(sink.mock.calls).toEqual([[120]]);
  });

  it("marks the byte count as unreadable when a counted request cannot report its size", async () => {
    const { page, tracker } = setup();
    const unreadable = { url: () => PROVIDER_HTTPS, resourceType: () => "image", sizes: async () => { throw new Error("sizes unavailable"); } } as unknown as Request;
    page.emit("requestfinished", unreadable);
    await tracker.settleByteCounts();

    expect(tracker.readFailed).toBe(true);
  });

  it("does not mark the byte count as unreadable for a request finished while paused", async () => {
    const { page, tracker } = setup();
    const unreadable = { url: () => PROVIDER_HTTPS, resourceType: () => "image", sizes: async () => { throw new Error("sizes unavailable"); } } as unknown as Request;
    tracker.pause();
    page.emit("requestfinished", unreadable);
    await tracker.settleByteCounts();
    tracker.resume();

    expect(tracker.readFailed).toBe(false);
  });
});

describe("ThirdPartyRequestTracker: entradas no contables y bloqueos", () => {
  // Host propio válido: «audited.example» es sufijo reservado y el normalizador lo rechaza, así que no sirve aquí.
  const OWN_HOST = "scan-fixture.example.net";
  const CDN_HOST = "redirect-target.example.org";
  const setupOwn = () => {
    const page = new FakePage();
    const counter: DiscardCounter = { discardedEntries: 0, unreadEntries: 0 };
    const tracker = new ThirdPartyRequestTracker(OWN_HOST, counter);
    tracker.attach(page as unknown as Page);
    return { page, counter, tracker };
  };
  it("does not list the requested host itself, nor count it as discarded", () => {
    const { page, tracker, counter } = setupOwn();
    emitExchange(page as unknown as EventEmitter, `https://${OWN_HOST}/own.js`, 200);

    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(0);
  });

  it("counts a request with an unreadable or non-http URL as discarded, without listing it", () => {
    const { page, tracker, counter } = setup();
    page.emit("request", fakeRequest("not a url"));
    page.emit("request", fakeRequest("data:text/plain,hola"));

    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(2);
  });

  it("counts a request blocked before its request event once, and never lists it afterwards", () => {
    const { page, tracker, counter } = setup();
    const blocked = fakeRequest(PROVIDER_HTTPS);
    tracker.markBlocked(blocked, "target_blocked");
    page.emit("request", blocked);

    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(1);
  });

  it("removes an already listed request when it is blocked, and counts that block only once", () => {
    const { page, tracker, counter } = setup();
    const request = fakeRequest(PROVIDER_HTTPS);
    page.emit("request", request);
    expect(tracker.entries()).toHaveLength(1);

    tracker.markBlocked(request, "request_budget_exceeded");
    tracker.markBlocked(request, "request_budget_exceeded");

    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(1);
  });

  it("adopts a redirected final host as its own: its listed entries leave the list and count as discarded", () => {
    const { page, tracker, counter } = setupOwn();
    emitExchange(page as unknown as EventEmitter, `https://${CDN_HOST}/app.js`, 200);
    emitExchange(page as unknown as EventEmitter, PROVIDER_HTTPS, 200);
    expect(tracker.entries().map((entry) => entry.hostname)).toEqual([CDN_HOST, "static.hotjar.com"]);

    tracker.adoptFinalHostname(`https://${CDN_HOST}/home`);

    expect(tracker.entries().map((entry) => entry.hostname)).toEqual(["static.hotjar.com"]);
    expect(counter.discardedEntries).toBe(1);
  });

  it("does not change the list for the requested host, an unreadable page URL, or a host already adopted", () => {
    const { page, tracker, counter } = setupOwn();
    emitExchange(page as unknown as EventEmitter, PROVIDER_HTTPS, 200);

    tracker.adoptFinalHostname(`https://${OWN_HOST}/`);
    tracker.adoptFinalHostname("not a url");
    expect(tracker.entries()).toHaveLength(1);
    expect(counter.discardedEntries).toBe(0);

    tracker.adoptFinalHostname("https://static.hotjar.com/after-redirect");
    tracker.adoptFinalHostname("https://static.hotjar.com/after-redirect");
    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(1);
  });
});

describe("ThirdPartyRequestTracker: mismo sitio", () => {
  it("does not list www. or subdomains of the requested site, and keeps real third parties", () => {
    const { page, tracker } = setup();
    emitExchange(page, `https://www.${HOST}/a.js`, 200);
    emitExchange(page, `https://cdnstatic.${HOST}/b.css`, 200);
    emitExchange(page, "https://static.hotjar.com/c", 200);
    expect(tracker.entries().map((e) => e.hostname)).toEqual(["static.hotjar.com"]);
  });
});

describe("ThirdPartyRequestTracker: intentos bloqueados por el método", () => {
  const post = (url: string): Request => ({ ...fakeRequest(url), method: () => "POST" }) as unknown as Request;
  const listed = { hostname: "static.hotjar.com", resourceType: "image", statusCode: null, outcome: "blocked", hasIdentifierParam: true };

  it.each([
    ["el bloqueo llega después de request", ["request", "block", "requestfailed"]],
    ["el bloqueo llega antes que request", ["block", "request", "requestfailed"]],
  ])("conserva la petición como intento, sin que requestfailed la pise, cuando %s", (_name, order) => {
    const { page, counter, tracker } = setup();
    const request = post(PROVIDER_HTTPS);
    for (const step of order) {
      if (step === "block") tracker.markBlocked(request, "method_blocked");
      else page.emit(step, request);
    }
    expect(tracker.entries()).toEqual([listed]);
    expect(counter.discardedEntries).toBe(0);
    expect(tracker.wasBlocked(request)).toBe(true);
  });

  it("un POST al propio sitio no entra en la lista de terceros", () => {
    const { tracker, counter } = setup();
    tracker.markBlocked(post(`https://www.${HOST}/api`), "method_blocked");
    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(1);
  });

  it.each(["target_blocked", "request_budget_exceeded"] as const)("un bloqueo por %s no se lista", (reason) => {
    const { page, tracker, counter } = setup();
    const request = post(PROVIDER_HTTPS);
    page.emit("request", request);
    tracker.markBlocked(request, reason);
    expect(tracker.entries()).toEqual([]);
    expect(counter.discardedEntries).toBe(1);
  });
});
