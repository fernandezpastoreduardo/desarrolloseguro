import { createServer } from "node:https";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { repeatOnHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";
import { PublicAuditCdpNetworkInterceptorV1, type PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: () => { certificate: string; privateKey: string } };

describe("public audit CDP network interceptor v1", () => {
  it("enables bounded request/response interception and continues an allowed read", async () => {
    const session = new FakeCdpSession();
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({ session });
    await interceptor.start();
    session.emit("Network.requestWillBeSent", networkRequest());
    session.emit("Fetch.requestPaused", requestPaused());

    const snapshot = await interceptor.snapshot();

    expect(session.calls).toContainEqual({ method: "Network.enable", params: {} });
    expect(session.calls).toContainEqual({
      method: "Fetch.enable",
      params: { patterns: [{ urlPattern: "*", requestStage: "Request" }, { urlPattern: "*", requestStage: "Response" }] },
    });
    expect(session.calls).toContainEqual({ method: "Fetch.continueRequest", params: { requestId: "fetch-1" } });
    expect(snapshot.timeline.events).toMatchObject([{ hostname: "example.org", method: "GET" }]);
    expect(snapshot.status).toBe("complete");
  });

  it("fails closed on a write request without retaining its body or URL", async () => {
    const session = new FakeCdpSession();
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({ session });
    await interceptor.start();
    session.emit("Network.requestWillBeSent", networkRequest({
      requestId: "network-write",
      request: { url: "https://example.org/account?token=secret", method: "POST", headers: {} },
    }));
    session.emit("Fetch.requestPaused", requestPaused({
      requestId: "fetch-write",
      networkId: "network-write",
      request: { url: "https://example.org/account?token=secret", method: "POST", headers: { "content-length": "25" } },
    }));

    const snapshot = await interceptor.snapshot();

    expect(session.calls).toContainEqual({
      method: "Fetch.failRequest",
      params: { requestId: "fetch-write", errorReason: "BlockedByClient" },
    });
    expect(snapshot.timeline.events[0]).toMatchObject({ blockedByAudit: true, method: "POST" });
    expect(JSON.stringify(snapshot)).not.toContain("secret");
    expect(JSON.stringify(snapshot)).not.toContain("account");
  });

  it("records a response-stage network error without sending it through the request gate", async () => {
    const session = new FakeCdpSession();
    const gateCalls: unknown[] = [];
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({
      session,
      gate: { inspect: (input) => {
        gateCalls.push(input);
        return { allowed: true, hostname: "example.org", method: "GET", reason: "allowed_read" };
      } },
    });
    await interceptor.start();
    session.emit("Network.requestWillBeSent", networkRequest());
    session.emit("Fetch.requestPaused", requestPaused({ responseErrorReason: "NameNotResolved" }));

    const snapshot = await interceptor.snapshot();

    expect(gateCalls).toEqual([]);
    expect(session.calls).toContainEqual({ method: "Fetch.continueRequest", params: { requestId: "fetch-1" } });
    expect(snapshot.status).toBe("incomplete");
    expect(snapshot.causeCode).toBe("network_response_failed");
    expect(snapshot.timeline.events[0]).toMatchObject({ failed: true });
    expect(JSON.stringify(snapshot)).not.toContain("NameNotResolved");
  });

  it("cleans up both CDP domains when startup only partially succeeds", async () => {
    const session = new FakeCdpSession();
    session.failMethods.add("Fetch.enable");
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({ session });

    await expect(interceptor.start()).rejects.toThrow("public_audit_cdp_start_failed");

    expect(session.calls).toContainEqual({ method: "Fetch.disable", params: {} });
    expect(session.calls).toContainEqual({ method: "Network.disable", params: {} });
    expect(session.listeners.size).toBe(0);
  });

  it("records redirect hops with one reused CDP network id", async () => {
    const session = new FakeCdpSession();
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({ session });
    await interceptor.start();
    session.emit("Network.requestWillBeSent", networkRequest());
    session.emit("Network.requestWillBeSent", networkRequest({
      request: { url: "https://cdn.example.net/landing?token=secret", method: "GET", headers: {} },
      redirectResponse: { status: 302, headers: { location: "https://cdn.example.net/landing?token=secret" } },
    }));
    session.emit("Network.responseReceived", {
      requestId: "network-1",
      response: { status: 200, headers: { "content-type": "text/html" } },
    });

    const snapshot = await interceptor.snapshot();

    expect(snapshot.timeline.events).toMatchObject([
      { hostname: "example.org", responseStatus: 302, redirectToHostname: "cdn.example.net", redirectFollowed: true },
      { hostname: "cdn.example.net", redirectedFromHostname: "example.org", responseStatus: 200 },
    ]);
    expect(JSON.stringify(snapshot)).not.toContain("landing");
    expect(JSON.stringify(snapshot)).not.toContain("token=secret");
  });

  it("streams selected response bodies and replays them without placing bytes in the snapshot", async () => {
    const canary = "body-canary";
    const session = new FakeCdpSession(Buffer.from(canary));
    const inspected: string[] = [];
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({
      session,
      isRelevantResponse: ({ contentType }) => contentType === "text/html",
      inspectResponseChunk: async (_metadata, bytes) => { inspected.push(Buffer.from(bytes).toString("utf8")); },
    });
    await interceptor.start();
    session.emit("Network.requestWillBeSent", networkRequest());
    session.emit("Fetch.requestPaused", requestPaused({
      requestId: "fetch-response",
      responseStatusCode: 200,
      responseHeaders: [{ name: "content-type", value: "text/html" }],
    }));

    const snapshot = await interceptor.snapshot();

    expect(inspected).toEqual([canary]);
    expect(session.calls).toContainEqual(expect.objectContaining({
      method: "Fetch.fulfillRequest",
      params: expect.objectContaining({ body: Buffer.from(canary).toString("base64") }),
    }));
    expect(JSON.stringify(snapshot)).not.toContain(canary);
  });

  it("detaches listeners and disables both CDP domains on close", async () => {
    const session = new FakeCdpSession();
    const interceptor = new PublicAuditCdpNetworkInterceptorV1({ session });
    await interceptor.start();
    await interceptor.close();

    expect(session.listeners.size).toBe(0);
    expect(session.calls).toContainEqual({ method: "Fetch.disable", params: {} });
    expect(session.calls).toContainEqual({ method: "Network.disable", params: {} });
  });

  it("captures and replays an HTTPS document through Chromium without exposing its canary", () => repeatOnHostNetworkChange(async () => {
    const hostname = "scan-fixture.example.net";
    const canary = "cdp-interceptor-response-canary";
    const html = `<html><body>${canary}</body></html>`;
    const fixture = createEphemeralHttpsFixture();
    const server = createServer({ key: fixture.privateKey, cert: fixture.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.write("<html><body>cdp-interceptor-");
      response.end("response-canary</body></html>");
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let interceptor: PublicAuditCdpNetworkInterceptorV1 | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({
        headless: true,
        args: ["--ignore-certificate-errors", `--host-resolver-rules=MAP ${hostname} 127.0.0.1`],
      });
      const context = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      const inspected: string[] = [];
      const fixtureGateCalls: Array<{ url: string; method: string; allowed: boolean }> = [];
      interceptor = new PublicAuditCdpNetworkInterceptorV1({
        session: {
          send: (method, params) => cdp.send(method as never, params as never),
          on: (eventName, listener) => cdp.on(eventName as never, listener as never),
          off: (eventName, listener) => cdp.off(eventName as never, listener as never),
        },
        gate: { inspect: (input) => {
          const request = input as { url?: string; method?: string };
          let allowed = false;
          try {
            const target = new URL(request.url ?? "");
            allowed = target.protocol === "https:" && target.hostname === hostname &&
              target.port === String(address.port) && target.pathname === "/" && request.method === "GET";
          } catch { /* malformed destinations stay denied */ }
          fixtureGateCalls.push({ url: request.url ?? "", method: request.method ?? "", allowed });
          return {
            allowed,
            hostname: allowed ? hostname : null,
            method: request.method ?? "UNKNOWN",
            reason: allowed ? "allowed_read" : "target_blocked",
          };
        } },
        isRelevantResponse: ({ resourceType, contentType }) => resourceType === "Document" && contentType === "text/html",
        inspectResponseChunk: async (_metadata, bytes) => { inspected.push(Buffer.from(bytes).toString("utf8")); },
      });
      await interceptor.start();

      await page.goto(`https://${hostname}:${address.port}/`, { waitUntil: "domcontentloaded" });
      const snapshot = await interceptor.snapshot();

      expect(snapshot.status).toBe("complete");
      expect(snapshot.timeline.events).toContainEqual(expect.objectContaining({
        hostname,
        responseStatus: 200,
        responseContentType: "text/html",
      }));
      expect(inspected.join("")).toBe(html);
      expect(await page.locator("body").innerText()).toBe(canary);
      await page.evaluate(async () => {
        try { await fetch("https://outside-fixture.example.net:9443/denied"); } catch { /* expected denial */ }
      });
      const afterDeniedRequest = await interceptor.snapshot();
      expect(fixtureGateCalls).toContainEqual(expect.objectContaining({
        url: "https://outside-fixture.example.net:9443/denied",
        allowed: false,
      }));
      expect(afterDeniedRequest.timeline.events).toContainEqual(expect.objectContaining({ blockedByAudit: true }));
      expect(JSON.stringify(snapshot)).not.toContain(canary);
      await interceptor.close();
      interceptor = undefined;
      await cdp.detach();
      await context.close();
    } finally {
      await interceptor?.close();
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }), 30_000);
});

function networkRequest(overrides: Record<string, unknown> = {}) {
  return {
    requestId: "network-1",
    request: { url: "https://example.org/index.html?token=secret", method: "GET", headers: { accept: "text/html" } },
    type: "Document",
    timestamp: 1,
    ...overrides,
  };
}

function requestPaused(overrides: Record<string, unknown> = {}) {
  return {
    requestId: "fetch-1",
    networkId: "network-1",
    request: { url: "https://example.org/index.html?token=secret", method: "GET", headers: { accept: "text/html" } },
    resourceType: "Document",
    ...overrides,
  };
}

class FakeCdpSession implements PublicAuditCdpSessionV1 {
  readonly calls: Array<{ method: string; params: Record<string, unknown> }> = [];
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly failMethods = new Set<string>();

  constructor(private readonly responseBody = Buffer.alloc(0)) {}

  async send(method: string, params: Record<string, unknown>): Promise<unknown> {
    this.calls.push({ method, params });
    if (this.failMethods.has(method)) throw new Error("fixture_cdp_failure");
    if (method === "Fetch.takeResponseBodyAsStream") return { stream: "stream-1" };
    if (method === "IO.read") return { data: this.responseBody.toString("base64"), base64Encoded: true, eof: true };
    return {};
  }

  on(eventName: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(eventName) ?? new Set();
    listeners.add(listener);
    this.listeners.set(eventName, listeners);
  }

  off(eventName: string, listener: (payload: unknown) => void): void {
    const listeners = this.listeners.get(eventName);
    listeners?.delete(listener);
    if (listeners?.size === 0) this.listeners.delete(eventName);
  }

  emit(eventName: string, payload: unknown): void {
    for (const listener of this.listeners.get(eventName) ?? []) listener(payload);
  }
}
