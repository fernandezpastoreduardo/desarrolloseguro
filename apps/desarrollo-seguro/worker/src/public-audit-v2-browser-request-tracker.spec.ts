import { EventEmitter } from "node:events";
import type { Page, Request, Response } from "playwright";
import { describe, expect, it, vi } from "vitest";
import type { PublicAuditV2BrowserThirdPartyRequest } from "./public-audit-v2-browser-observation-types.js";
import { type DiscardCounter, ThirdPartyRequestTracker } from "./public-audit-v2-browser-request-tracker.js";

/*
 * Registro de terceros con páginas falsas: los eventos de red se emiten a mano. Cubre la pierna interna de Chromium por
 * HSTS (no es una petición efectuada) y que las redirecciones de red normales siguen registrándose.
 */

const HOST = "audited.example";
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
  const counter: DiscardCounter = { discardedEntries: 0 };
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
    const tracker = new ThirdPartyRequestTracker(HOST, { discardedEntries: 0 }, undefined, undefined, sink);
    tracker.attach(page as unknown as Page);
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/a.js", 120));
    tracker.pause();
    page.emit("requestfinished", fakeSizedRequest("https://static.hotjar.com/b.js", 500));
    await tracker.settleByteCounts();

    expect(sink.mock.calls).toEqual([[120]]);
  });
});
