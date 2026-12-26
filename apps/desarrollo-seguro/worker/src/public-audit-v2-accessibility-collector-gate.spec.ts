import { describe, expect, it, vi } from "vitest";
import type { Browser } from "playwright";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";

/*
 * El colector de accesibilidad debe usar la misma puerta de peticiones que el de rendimiento (PrivacyBrowserRequestGate
 * instalada con installRequestGate). Este doble de navegador comprueba que la puerta se instala en cada contexto de carga
 * y que decide igual que en rendimiento: se aborta lo que no es lectura pública y se deja pasar lo demás.
 */

type Handler = (route: FakeRoute) => Promise<void>;
type FakeRoute = { request(): { url(): string; method(): string }; abort: ReturnType<typeof vi.fn>; fallback: ReturnType<typeof vi.fn> };

function fakeBrowser() {
  const page = {
    goto: vi.fn(async () => ({ status: () => 200 })),
    waitForLoadState: vi.fn(async () => undefined),
    waitForFunction: vi.fn(async () => undefined),
    url: () => "https://example.com/",
    evaluate: vi.fn(async () => ({ htmlLang: "es", title: "Portada", elements: [] })),
  };
  const cdp = {
    on: vi.fn(),
    send: vi.fn(async (method: string) => {
      if (method === "DOM.getDocument") return { root: { nodeId: 1 } };
      if (method === "DOM.querySelectorAll") return { nodeIds: [] };
      if (method === "Accessibility.getFullAXTree") return { nodes: [] };
      return {};
    }),
  };
  const context = {
    route: vi.fn<(pattern: string, handler: Handler) => Promise<void>>(async () => undefined),
    routeWebSocket: vi.fn(async () => undefined),
    newPage: vi.fn(async () => page),
    newCDPSession: vi.fn(async () => cdp),
    close: vi.fn(async () => undefined),
  };
  const browser = { newContext: vi.fn(async () => context), version: () => "1.66.1" };
  return { browser: browser as unknown as Browser, context };
}

function fakeRoute(url: string, method: string): FakeRoute {
  return {
    request: () => ({ url: () => url, method: () => method }),
    abort: vi.fn(async () => undefined),
    fallback: vi.fn(async () => undefined),
  };
}

describe("colector de accesibilidad: puerta de peticiones", () => {
  it("instala la puerta de peticiones en el contexto de cada carga", async () => {
    const { browser, context } = fakeBrowser();
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: "https://example.com/", now: () => 0, timeoutMs: 15_000 });

    await runLoad("mobile", 1, [...PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1]);

    expect(context.route).toHaveBeenCalledWith("**/*", expect.any(Function));
  });

  it("aborta lo que la puerta no admite y deja pasar las lecturas del host pedido", async () => {
    const { browser, context } = fakeBrowser();
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: "https://example.com/", now: () => 0, timeoutMs: 15_000 });
    await runLoad("desktop", 1, [...PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1]);

    const handler = context.route.mock.calls[0]?.[1] as Handler;
    const post = fakeRoute("https://example.com/envio", "POST");
    const loopback = fakeRoute("http://127.0.0.1/", "GET");
    const read = fakeRoute("https://example.com/a.css", "GET");
    await handler(post);
    await handler(loopback);
    await handler(read);

    expect(post.abort).toHaveBeenCalled();
    expect(loopback.abort).toHaveBeenCalled();
    expect(read.fallback).toHaveBeenCalled();
    expect(read.abort).not.toHaveBeenCalled();
  });
});
