import { createServer } from "node:https";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { chromium, type CDPSession } from "playwright";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import {
  capturePublicAuditBrowserNavigationV1,
  openPublicAuditBrowserNavigationSessionV1,
  type PublicAuditNavigationPageV1,
} from "./public-audit-browser-navigation-producer-v1.js";
import { repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: () => { certificate: string; privateKey: string } };

const hostname = "example.org";

describe("public audit browser navigation producer v1", () => {
  it("runs bounded navigation in order and returns only a sanitized timeline", async () => {
    const calls: string[] = [];
    const session = new FakeCdpSession();
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage(calls, "https://final.example.net/path?token=url-canary", undefined, session),
      session,
      gate: { inspect: (input) => {
        const request = input as { url: string; method: string };
        calls.push("gate");
        return { allowed: true, hostname, method: request.method, reason: "allowed_read" };
      } },
    });

    expect(calls).toEqual(["goto:https://example.org/", "gate", "wait:1000"]);
    expect(session.calls.map(({ method }) => method)).toEqual([
      "Network.enable", "Fetch.enable", "Fetch.continueRequest", "Fetch.disable", "Network.disable",
    ]);
    expect(session.detached).toBe(true);
    expect(result).toMatchObject({ status: "complete", hostname, finalHostname: "final.example.net" });
    expect(result.timeline.events).toContainEqual(expect.objectContaining({ hostname: "example.org" }));
    expect(JSON.stringify(result)).not.toContain("url-canary");
  });

  it("keeps CDP active across a consent phase boundary and closes only on request", async () => {
    const calls: string[] = [];
    const session = new FakeCdpSession();
    const observer = await openPublicAuditBrowserNavigationSessionV1({
      hostname,
      page: fakePage(calls, "https://example.org/", undefined, session),
      session,
      gate: permissiveGate,
    });

    const before = await observer.navigate();
    expect(before.status).toBe("complete");
    expect(session.detached).toBe(false);
    expect(session.calls.some(({ method }) => method === "Fetch.disable")).toBe(false);
    observer.setPhase("rejected");
    session.emit("Network.requestWillBeSent", {
      requestId: "network-rejected",
      request: { url: "https://example.org/choice", method: "GET", headers: {} },
      type: "XHR",
    });
    session.emit("Fetch.requestPaused", {
      requestId: "fetch-rejected",
      networkId: "network-rejected",
      request: { url: "https://example.org/choice", method: "GET", headers: {} },
    });
    session.emit("Network.loadingFinished", { requestId: "network-rejected" });

    const after = await observer.snapshot();
    expect(after.timeline.events).toContainEqual(expect.objectContaining({
      hostname: "example.org",
      phaseAtStart: "rejected",
    }));
    expect(session.detached).toBe(false);
    const closed = await observer.close();
    expect(closed.status).toBe("complete");
    expect(session.detached).toBe(true);
    expect(session.calls).toContainEqual({ method: "Fetch.disable", params: {} });
  });

  it("reloads the accepted page through the same CDP observer and labels its traffic accepted", async () => {
    const calls: string[] = [];
    const session = new FakeCdpSession();
    const observer = await openPublicAuditBrowserNavigationSessionV1({
      hostname,
      page: fakePage(calls, "https://example.org/", undefined, session),
      session,
      gate: permissiveGate,
    });

    await observer.navigate();
    observer.setPhase("accepted");
    const afterReload = await observer.reload();

    expect(afterReload).toMatchObject({ status: "complete", finalHostname: hostname });
    expect(afterReload.timeline.events).toContainEqual(expect.objectContaining({ phaseAtStart: "accepted" }));
    expect(calls).toContain("reload");
    expect(session.detached).toBe(false);
    await observer.close();
  });

  it("rejects an invalid hostname before touching the page or CDP session", async () => {
    const calls: string[] = [];
    const session = new FakeCdpSession();

    await expect(capturePublicAuditBrowserNavigationV1({
      hostname: "https://example.org/path",
      page: fakePage(calls),
      session,
      gate: permissiveGate,
    })).rejects.toThrow("public_audit_navigation_target_invalid");

    expect(calls).toEqual([]);
    expect(session.calls).toEqual([]);
  });

  it("reports navigation timeout as incomplete and still closes its owned session", async () => {
    const calls: string[] = [];
    const timeout = new Error("navigation_timeout");
    timeout.name = "TimeoutError";
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage(calls, "https://example.org/", timeout),
      session: new FakeCdpSession(),
      gate: permissiveGate,
    });

    expect(result).toMatchObject({ status: "incomplete", causeCode: "capture_timeout" });
  });

  it("does not report a navigation without an HTTP response as complete", async () => {
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage([], "https://example.org/", undefined, undefined, null),
      session: new FakeCdpSession(),
      gate: permissiveGate,
    });

    expect(result).toMatchObject({ status: "failed", causeCode: "capture_navigation_failed" });
  });

  it("reports navigation errors and cleanup failures without exposing exceptions", async () => {
    const navFailure = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage([], "https://example.org/", new Error("private navigation canary")),
      session: new FakeCdpSession(),
      gate: permissiveGate,
    });
    const cleanupSession = new FakeCdpSession();
    cleanupSession.failDetach = true;
    const cleanupFailure = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage([]),
      session: cleanupSession,
      gate: permissiveGate,
    });

    expect(navFailure).toMatchObject({ status: "failed", causeCode: "capture_navigation_failed" });
    expect(cleanupFailure).toMatchObject({ status: "failed", causeCode: "capture_cleanup_failed" });
    expect(JSON.stringify(navFailure)).not.toContain("private navigation canary");
  });

  it("classifies known browser transport failures without exposing the browser error", async () => {
    const cases = [
      ["ERR_CERT_AUTHORITY_INVALID", "capture_tls_failed"],
      ["ERR_TUNNEL_CONNECTION_FAILED", "capture_proxy_tunnel_failed"],
      ["ERR_NAME_NOT_RESOLVED", "capture_dns_failed"],
      ["ERR_CONNECTION_REFUSED", "capture_network_failed"],
      ["ERR_UNRECOGNIZED_FIXTURE", "capture_navigation_failed"],
    ] as const;
    for (const [browserCode, causeCode] of cases) {
      const result = await capturePublicAuditBrowserNavigationV1({
        hostname,
        page: fakePage([], "https://example.org/secret-path?token=canary",
          new Error(`page.goto: net::${browserCode} at https://example.org/secret-path?token=canary`)),
        session: new FakeCdpSession(),
        gate: permissiveGate,
      });

      expect(result).toMatchObject({ status: "failed", causeCode });
      expect(JSON.stringify(result)).not.toMatch(/ERR_|secret-path|token=canary/u);
    }
  });

  it("hands the closed network cause to the internal caller without changing the public cause code", async () => {
    const onNetworkFailure = vi.fn<(cause: string) => void>();
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage([], "https://example.org/", new Error("page.goto: net::ERR_NETWORK_CHANGED at https://example.org/?token=canary")),
      session: new FakeCdpSession(),
      gate: permissiveGate,
      onNetworkFailure,
    });

    expect(onNetworkFailure.mock.calls).toEqual([["network_changed"]]);
    expect(result).toMatchObject({ status: "failed", causeCode: "capture_navigation_failed" });
    expect(JSON.stringify(result)).not.toMatch(/ERR_|network_changed|canary/u);
  });

  it("keeps a failed CDP cleanup visible when navigation also fails", async () => {
    const session = new FakeCdpSession();
    session.failMethods.add("Network.disable");
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage([], "https://example.org/", new Error("navigation_canary")),
      session,
      gate: permissiveGate,
    });

    expect(result).toMatchObject({ status: "failed", causeCode: "capture_cleanup_failed" });
    expect(JSON.stringify(result)).not.toContain("navigation_canary");
  });

  it("reports CDP startup failure separately from navigation failure", async () => {
    const calls: string[] = [];
    const session = new FakeCdpSession();
    session.failMethods.add("Fetch.enable");
    const result = await capturePublicAuditBrowserNavigationV1({
      hostname,
      page: fakePage(calls),
      session,
      gate: permissiveGate,
    });

    expect(result).toMatchObject({ status: "failed", causeCode: "capture_protocol_failed" });
    expect(calls).toEqual([]);
    expect(session.detached).toBe(true);
  });

  it("valida hostnames de entrada y finales con el módulo canónico V2 de core, no con la política V1", () => {
    const source = readFileSync(fileURLToPath(import.meta.url).replace(/\.spec\.ts$/u, ".ts"), "utf8");
    expect(source).toMatch(/import \{ normalizePublicAuditHostname \} from "@desarrolloseguro\/core";/u);
    expect(source).not.toMatch(/\bnormalizeHostname\b/u);
  });

  it("keeps the producer's relative import graph outside private browser and runtime modules", () => {
    const sourcePath = fileURLToPath(import.meta.url).replace(/\.spec\.ts$/u, ".ts");
    const visited = new Set<string>();
    const pending = [sourcePath];
    while (pending.length > 0) {
      const currentPath = pending.pop()!;
      if (visited.has(currentPath)) continue;
      visited.add(currentPath);
      const source = readFileSync(currentPath, "utf8");
      for (const match of source.matchAll(/from\s+["'](\.[^"']+)["']/gu)) {
        const importPath = match[1];
        if (!importPath) continue;
        const resolvedPath = resolve(dirname(currentPath), importPath.replace(/\.js$/u, ".ts"));
        if (readableSource(resolvedPath)) pending.push(resolvedPath);
      }
    }

    const graph = [...visited].join("\n");
    expect(graph).not.toMatch(/privacy-browser|internal-audit|processor-auditor|runtime-coordinator|transport-v1-executor/iu);
    expect(graph).toContain("public-audit-request-gate-v1.ts");
  });

  it("captures a fixture through Chromium and blocks a different host before connecting", async () => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      const fixtureHost = "scan-fixture.example.net";
      const html = "<html><body>navigation-body-canary<script>fetch('https://outside.example.net:9443/denied').catch(() => {});</script></body></html>";
      const fixture = createEphemeralHttpsFixture();
      const server = createServer({ key: fixture.privateKey, cert: fixture.certificate }, (request, response) => {
        if (request.url === "/") {
          response.writeHead(302, { location: "/landing" });
          response.end();
          return;
        }
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(html);
      });
      let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
      let cdp: CDPSession | undefined;
      try {
        await new Promise<void>((resolve, reject) => {
          server.once("error", reject);
          server.listen(0, "127.0.0.1", resolve);
        });
        const address = server.address();
        if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
        browser = await chromium.launch({
          headless: true,
          args: ["--ignore-certificate-errors", `--host-resolver-rules=MAP ${fixtureHost} 127.0.0.1`],
        });
        const context = await browser.newContext({ ignoreHTTPSErrors: true });
        const page = await context.newPage();
        cdp = await context.newCDPSession(page);
        const inspectedBodies: string[] = [];
        const gateCalls: Array<{ url: string; allowed: boolean }> = [];
        const pagePort: PublicAuditNavigationPageV1 = {
          goto: (url, options) => {
            const target = new URL(url);
            target.port = String(address.port);
            return page.goto(target.toString(), options);
          },
          url: () => page.url(),
          waitForTimeout: (milliseconds) => page.waitForTimeout(milliseconds),
        };
        const result = await capturePublicAuditBrowserNavigationV1({
          hostname: fixtureHost,
          page: pagePort,
          onNetworkFailure,
          session: {
            send: (method, params) => cdp!.send(method as never, params as never),
            on: (eventName, listener) => cdp!.on(eventName as never, listener as never),
            off: (eventName, listener) => cdp!.off(eventName as never, listener as never),
            detach: () => cdp!.detach(),
          },
          gate: { inspect: (input) => {
            const request = input as { url: string; method: string };
            const target = new URL(request.url);
            const allowed = target.protocol === "https:" && target.hostname === fixtureHost &&
              target.port === String(address.port) && request.method === "GET";
            gateCalls.push({ url: request.url, allowed });
            return {
              allowed,
              hostname: allowed ? fixtureHost : null,
              method: request.method,
              reason: allowed ? "allowed_read" : "target_blocked",
            };
          } },
          isRelevantResponse: ({ contentType }) => contentType === "text/html",
          inspectResponseChunk: async (_metadata, bytes) => { inspectedBodies.push(Buffer.from(bytes).toString("utf8")); },
        });

        expect(result.status).toBe("complete");
        expect(result.hostname).toBe(fixtureHost);
        expect(result.finalHostname).toBe(fixtureHost);
        expect(result.timeline.events).toContainEqual(expect.objectContaining({ responseStatus: 302, redirectToHostname: fixtureHost }));
        expect(result.timeline.events).toContainEqual(expect.objectContaining({ blockedByAudit: true }));
        expect(gateCalls).toContainEqual(expect.objectContaining({ url: "https://outside.example.net:9443/denied", allowed: false }));
        expect(inspectedBodies.join("")).toBe(html);
        expect(JSON.stringify(result)).not.toContain("navigation-body-canary");
        await context.close();
      } finally {
        await browser?.close().catch(() => undefined);
        if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  }, 30_000);
});

const permissiveGate = {
  inspect: (input: unknown) => {
    const request = input as { url: string; method: string };
    return { allowed: true, hostname, method: request.method, reason: "allowed_read" as const };
  },
};

function fakePage(
  calls: string[],
  currentUrl = "https://example.org/",
  navigationError?: Error,
  session?: FakeCdpSession,
  navigationResult: unknown = {},
): PublicAuditNavigationPageV1 {
  return {
    goto: async (url) => {
      calls.push(`goto:${url}`);
      if (navigationError) throw navigationError;
      session?.emit("Network.requestWillBeSent", {
        requestId: "network-1",
        request: { url: "https://example.org/index.html?token=url-canary", method: "GET", headers: {} },
        type: "Document",
      });
      session?.emit("Fetch.requestPaused", {
        requestId: "fetch-1",
        networkId: "network-1",
        request: { url: "https://example.org/index.html?token=url-canary", method: "GET", headers: {} },
      });
      return navigationResult;
    },
    reload: async () => {
      calls.push("reload");
      session?.emit("Network.requestWillBeSent", {
        requestId: "network-reload",
        request: { url: "https://example.org/reloaded", method: "GET", headers: {} },
        type: "Document",
      });
      session?.emit("Fetch.requestPaused", {
        requestId: "fetch-reload",
        networkId: "network-reload",
        request: { url: "https://example.org/reloaded", method: "GET", headers: {} },
      });
      session?.emit("Network.loadingFinished", { requestId: "network-reload" });
      return navigationResult;
    },
    url: () => currentUrl,
    waitForTimeout: async (milliseconds) => { calls.push(`wait:${milliseconds}`); },
  };
}

class FakeCdpSession implements PublicAuditCdpSessionV1 {
  readonly calls: Array<{ method: string; params: Record<string, unknown> }> = [];
  readonly listeners = new Map<string, Set<(payload: unknown) => void>>();
  readonly failMethods = new Set<string>();
  failDetach = false;
  detached = false;

  async send(method: string, params: Record<string, unknown>): Promise<unknown> {
    this.calls.push({ method, params });
    if (this.failMethods.has(method)) throw new Error("fixture_cdp_failure");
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

  async detach(): Promise<void> {
    if (this.failDetach) throw new Error("session_detach_failed");
    this.detached = true;
  }

  emit(eventName: string, payload: unknown): void {
    for (const listener of this.listeners.get(eventName) ?? []) listener(payload);
  }
}

function readableSource(path: string): boolean {
  try {
    readFileSync(path, "utf8");
    return true;
  } catch {
    return false;
  }
}
