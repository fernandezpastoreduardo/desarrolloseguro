import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";

/*
 * Chromium real contra un servidor loopback, a través de un proxy HTTP loopback que este test levanta. Sin red externa.
 * El banner de la página siembra una cookie antes del clic; «Rechazar» la borra, crea otra, escribe almacenamiento y
 * dispara una petición de tercero posterior al clic.
 */
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "tracker.example.org";
const SEED_COOKIE_VALUE = "ds-seed-cookie-value-4c1e";
const AFTER_COOKIE_VALUE = "ds-after-cookie-value-8b2d";
const SECRET_STORAGE = "ds-reject-storage-value-17fa";
const SECRET_QUERY = "ds-secret-query-value-63e0";
const PAGE_TITLE = "Titulo de prueba del banner";
const chromiumAvailable = existsSync(chromium.executablePath());

const BANNER_SCRIPT = `
<script>
document.querySelector("button").addEventListener("click", () => {
  document.cookie = "ds_consent_seed=; Path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  document.cookie = "ds_after_reject=${AFTER_COOKIE_VALUE}; Path=/";
  localStorage.setItem("ds_reject_key", "${SECRET_STORAGE}");
  const beacon = new Image();
  beacon.src = "http://${TRACKER_HOST}/beacon.gif?uid=${SECRET_QUERY}";
});
</script>`;

function page(body: string, extraHead = ""): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${PAGE_TITLE}</title>${extraHead}</head><body><main><h1>Portada de prueba</h1>${body}</main></body></html>`;
}

describe.skipIf(!chromiumAvailable)("public audit V2 consent reject step Chromium integration", () => {
  const servers: Server[] = [];
  /** Conexiones que los proxies de prueba dejan abiertas: se destruyen antes de cerrar los servidores. */
  const openSockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of openSockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) await closeServer(server);
  });

  it("applies the reject click once, reads state after it and reports only post-click third-party requests", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/pixel.gif") || request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/banner") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_consent_seed=${SEED_COOKIE_VALUE}; Path=/; SameSite=Lax`,
        });
        response.end(page(`<button type="button">Rechazar</button>
<img alt="" src="http://${TRACKER_HOST}/pixel.gif?uid=${SECRET_QUERY}">${BANNER_SCRIPT}`));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    const { proxyUrl, proxiedHostnames } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/banner`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.cookies).toEqual([expect.objectContaining({ name: "ds_consent_seed", domain: FIXTURE_HOST })]);
    expect(result.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: TRACKER_HOST, outcome: "completed", hasIdentifierParam: true }),
    ]);
    expect(result.afterReject).toBeDefined();
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete", pendingRequestCount: 0 });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    // Lecturas tras el clic: la cookie sembrada desaparece y aparecen la nueva y el almacenamiento escrito por el clic.
    expect(result.afterReject.cookies.map((cookie) => cookie.name).sort()).toEqual(["ds_after_reject"]);
    expect(result.afterReject.webStorage).toEqual([
      { storageKind: "local_storage", keyName: "ds_reject_key", hostname: FIXTURE_HOST },
    ]);
    // Delta: solo la petición del clic; la imagen de la carga previa no aparece en el bloque posterior.
    expect(result.afterReject.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: TRACKER_HOST, hasIdentifierParam: true }),
    ]);
    expect(result.afterReject.thirdPartyRequests).toHaveLength(1);
    expect(proxiedHostnames.filter((hostname) => hostname === TRACKER_HOST)).toHaveLength(2);
    // Salida serializada: sin valores de cookies, almacenamiento, consultas ni textos de la página.
    const serialized = JSON.stringify(result);
    for (const secret of [SEED_COOKIE_VALUE, AFTER_COOKIE_VALUE, SECRET_STORAGE, SECRET_QUERY, PAGE_TITLE, "Portada de prueba", "Rechazar"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("reports control_not_found and no reads when the page has no reject control", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/plain") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button">Configurar</button>`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/plain`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toEqual({ status: "control_not_found" });
  });

  it("reports control_ambiguous and no reads when two distinct reject controls exist", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/two") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button">Rechazar todo</button><button type="button">Solo necesarias</button>`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/two`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toEqual({ status: "control_ambiguous" });
    expect(JSON.stringify(result)).not.toContain("Solo necesarias");
  });

  it("applies the reject click on a button without a recognized name, located by its OneTrust id", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url !== "/by-id") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(page(`<button type="button" id="onetrust-reject-all-handler">Opciones</button>${BANNER_SCRIPT}`));
    });
    const { proxyUrl } = await startFixtureAndProxy(fixture);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/by-id`,
      proxyUrl,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      afterObserve: createPublicAuditV2RejectAfterObserve(),
    });

    expect(result.status).toBe("observed");
    expect(result.afterReject).toMatchObject({ status: "applied", pageLoad: "complete" });
    if (result.afterReject?.status !== "applied") throw new Error("afterReject_not_applied");
    expect(result.afterReject.cookies.map((cookie) => cookie.name)).toEqual(["ds_after_reject"]);
    // Delta: la baliza que dispara el clic es la única petición de tercero posterior.
    expect(result.afterReject.thirdPartyRequests).toHaveLength(1);
    // El identificador DOM y el nombre del botón no salen en la observación.
    const serialized = JSON.stringify(result);
    for (const secret of ["onetrust-reject-all-handler", "Opciones", AFTER_COOKIE_VALUE, SECRET_STORAGE]) {
      expect(serialized).not.toContain(secret);
    }
  });

  /** Levanta el servidor de fixtures y un proxy HTTP que reenvía las peticiones absolutas a él. */
  async function startFixtureAndProxy(fixture: Server): Promise<{ proxyUrl: string; proxiedHostnames: string[] }> {
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    trackConnections(proxy, openSockets);
    const proxyPort = await listen(proxy);
    return { proxyUrl: `http://127.0.0.1:${proxyPort}`, proxiedHostnames };
  }
});

function trackConnections(server: Server, sockets: Socket[]): void {
  server.on("connection", (socket) => sockets.push(socket));
}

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
