import { describe, expect, it, vi } from "vitest";
import type { BrowserContext } from "playwright";
import { isThirdPartyPrivacyHost } from "@desarrolloseguro/core";
import { PrivacyBrowserRequestGate } from "./privacy-browser-request-gate.js";
import { installRequestGate, type PrivacyBrowserRequestLedger } from "./privacy-browser-request-recorder.js";

function makeGate(maxRequests = 10) {
  return new PrivacyBrowserRequestGate({
    requestedHostname: "example.com",
    isThirdPartyHost: isThirdPartyPrivacyHost,
    maxRequests,
  });
}

function makeLedger(): PrivacyBrowserRequestLedger {
  return {
    requestCount: 0,
    blockedRequestCount: 0,
    thirdPartyRequestHosts: new Set(),
    signalHosts: new Set(),
    overflow: false,
  };
}

type FakeRoute = {
  request: () => { url: () => string; method: () => string };
  abort: (error?: string) => Promise<void>;
  fallback: () => Promise<void>;
};

type FakeSocket = {
  url: () => string;
  close: (options: { code?: number; reason?: string }) => void;
};

function makeContext() {
  let routeHandler: ((route: FakeRoute) => Promise<void>) | undefined;
  let socketHandler: ((socket: FakeSocket) => void) | undefined;
  const context = {
    route: vi.fn(async (_pattern: string, handler: (route: FakeRoute) => Promise<void>) => { routeHandler = handler; }),
    routeWebSocket: vi.fn(async (_pattern: string, handler: (socket: FakeSocket) => void) => { socketHandler = handler; }),
  } as unknown as BrowserContext;
  return {
    context,
    async route(request: { url: string; method: string }) {
      if (!routeHandler) throw new Error("route_not_registered");
      const abort = vi.fn(async () => undefined);
      const fallback = vi.fn(async () => undefined);
      await routeHandler({ request: () => ({ url: () => request.url, method: () => request.method }), abort, fallback });
      return { abort, fallback };
    },
    socket(url: string) {
      if (!socketHandler) throw new Error("socket_not_registered");
      const close = vi.fn();
      socketHandler({ url: () => url, close });
      return close;
    },
  };
}

describe("installRequestGate", () => {
  it("records allowed HTTP requests once and preserves host order and deduplication", async () => {
    const fake = makeContext();
    const ledger = makeLedger();
    const flowHosts = await installRequestGate(fake.context, makeGate(), ledger);
    const first = await fake.route({ url: "https://cdn.example.net/a.js", method: "GET" });
    await fake.route({ url: "https://cdn.example.net/b.js", method: "HEAD" });
    const sameSite = await fake.route({ url: "https://www.example.com/", method: "GET" });

    expect(first.fallback).toHaveBeenCalledOnce();
    expect(sameSite.fallback).toHaveBeenCalledOnce();
    expect(ledger.requestCount).toBe(3);
    expect([...ledger.signalHosts]).toEqual(["cdn.example.net", "www.example.com"]);
    expect([...ledger.thirdPartyRequestHosts]).toEqual(["cdn.example.net"]);
    expect([...flowHosts]).toEqual(["cdn.example.net", "www.example.com"]);
  });

  it("aborts a blocked request, invokes its callback, and records the cause", async () => {
    const fake = makeContext();
    const ledger = makeLedger();
    const gate = makeGate();
    gate.inspect("https://example.com/consume", "POST");
    const blocked = vi.fn();
    await installRequestGate(fake.context, gate, ledger, blocked);
    const request = { url: () => "https://example.com/consume", method: () => "POST" };
    const result = await fake.route({ url: request.url(), method: request.method() });

    expect(result.abort).toHaveBeenCalledWith("blockedbyclient");
    expect(result.fallback).not.toHaveBeenCalled();
    expect(blocked).toHaveBeenCalledOnce();
    expect(ledger.blockedRequestCount).toBe(1);
  });

  it("closes every WebSocket and marks a request-budget overflow", async () => {
    const fake = makeContext();
    const ledger = makeLedger();
    const gate = makeGate(1);
    await installRequestGate(fake.context, gate, ledger);
    await fake.route({ url: "https://example.com/", method: "GET" });
    const close = fake.socket("wss://tracker.example.net/socket");

    expect(close).toHaveBeenCalledWith({ code: 1008, reason: "websocket_blocked" });
    expect(ledger.requestCount).toBe(2);
    expect(ledger.blockedRequestCount).toBe(1);
    expect(ledger.overflow).toBe(true);
    expect([...ledger.thirdPartyRequestHosts]).toEqual([]);
  });
});
