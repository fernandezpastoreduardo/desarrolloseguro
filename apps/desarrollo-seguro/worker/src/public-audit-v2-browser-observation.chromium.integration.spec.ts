import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";

/*
 * Chromium real contra un servidor loopback, a través de un proxy HTTP loopback mínimo que este test levanta.
 * El proxy reenvía cualquier petición absoluta al servidor de fixtures y registra los hostnames que recibe: así se
 * comprueba que el navegador sale solo por el proxy obligatorio, sin DNS ni red externa.
 * Limitación: el recurso de terceros se sirve desde el mismo proceso; solo se verifica metadatos, no tráfico real.
 */
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "tracker.example.org";
const SECRET_COOKIE = "ds-secret-cookie-value-7f3a";
const SECRET_STORAGE = "ds-secret-storage-value-91bc";
const SECRET_QUERY = "ds-secret-query-value-55";
const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("public audit V2 browser observation Chromium integration", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await closeServer(server);
  });

  it("observes cookies, storage keys and third-party requests only through the egress proxy, without leaking values", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/pixel.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_public_session=${SECRET_COOKIE}; Path=/; HttpOnly; SameSite=Lax`,
        });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>localStorage.setItem("ds_public_key", "${SECRET_STORAGE}"); sessionStorage.setItem("ds_session_key", "${SECRET_STORAGE}");</script>
<img alt="" src="http://${TRACKER_HOST}/pixel.gif?uid=${SECRET_QUERY}"></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    // Las URL usan el puerto implícito 80: la puerta de peticiones solo admite 80/443, y el proxy de prueba
    // redirige esas peticiones al servidor de fixtures real.

    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);

    const launcher: BrowserLauncher = (options) => chromium.launch(options);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher,
      settleMs: 200,
      timeoutMs: 30_000,
    });

    expect(result.failureCode).toBeNull();
    expect(result.status).toBe("observed");
    expect(result.requestedHostname).toBe(FIXTURE_HOST);
    expect(result.cookies).toEqual([
      { name: "ds_public_session", domain: FIXTURE_HOST, secure: false, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
    ]);
    expect(result.webStorage).toEqual(expect.arrayContaining([
      { storageKind: "local_storage", keyName: "ds_public_key", hostname: FIXTURE_HOST },
      { storageKind: "session_storage", keyName: "ds_session_key", hostname: FIXTURE_HOST },
    ]));
    expect(result.thirdPartyRequests).toEqual([
      { hostname: TRACKER_HOST, resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ]);
    expect(proxiedHostnames).toEqual(expect.arrayContaining([FIXTURE_HOST, TRACKER_HOST]));
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(SECRET_COOKIE);
    expect(serialized).not.toContain(SECRET_STORAGE);
    expect(serialized).not.toContain(SECRET_QUERY);
    expect(serialized).not.toContain("pixel.gif");
  });
});

/** Proxy HTTP mínimo: reenvía la petición absoluta al servidor de fixtures y anota el hostname solicitado. */
function forwardThroughProxy(
  request: IncomingMessage,
  response: ServerResponse,
  fixturePort: number,
  proxiedHostnames: string[],
): void {
  const target = new URL(request.url ?? "");
  proxiedHostnames.push(target.hostname);
  const upstream = httpRequest(
    {
      host: "127.0.0.1",
      port: fixturePort,
      method: request.method,
      path: `${target.pathname}${target.search}`,
      headers: { ...request.headers, host: target.host },
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );
  upstream.on("error", () => {
    response.writeHead(502);
    response.end();
  });
  request.pipe(upstream);
}

function portOf(server: Server): number {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
  return (address as AddressInfo).port;
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(portOf(server)));
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
