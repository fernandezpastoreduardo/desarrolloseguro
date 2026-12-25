/**
 * Laboratorio del dictamen 49: ¿entrega Chromium el cuerpo de un envío que la puerta aborta? Una página local imita el
 * envío de Clarity (cuerpo gzip) por cada vía del navegador hacia nombres bajo `clarity.ms`. Nada sale a la red: la
 * puerta aborta el POST y el proxy de prueba solo conoce el servidor local (registra lo que recibiera).
 */
import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { isClarityEvidence } from "./public-audit-v2-clarity-evidence.js";

const FIXTURE_HOST = "scan-fixture.example.net";
const ALL = ["page_url", "page_title", "browser_device", "page_content", "user_session_ids"];
const SECRET = "ds-secret-clarity-value-4471";

/** Sobre y eventos con el formato de clarity-js; los valores son ficticios y no deben salir de la observación. */
const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head>
<body><main><h1>Portada de prueba</h1></main><script>
(async () => {
  const payload = JSON.stringify({
    e: ["0.7.0", 1, 0, 10, "proj", "${SECRET}", "${SECRET}", 1, 0, 0, 0, "http://${FIXTURE_HOST}/"],
    a: [[1, 1, 0, ["agent"], 3, ["Fixture"]]],
    p: [[2, 5, 1, "DIV"]],
  });
  const bytes = new Uint8Array(await new Response(
    new Blob([payload]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const url = (name) => "https://" + name + ".clarity.ms/collect";
  const swallow = () => undefined;
  const xhr = (name, body) => { const x = new XMLHttpRequest(); x.open("POST", url(name), true); x.send(body); };
  fetch(url("fetch-bytes"), { method: "POST", body: bytes, mode: "no-cors" }).catch(swallow);
  fetch(url("fetch-blob"), { method: "POST", body: new Blob([bytes]), mode: "no-cors" }).catch(swallow);
  fetch(url("fetch-keepalive"), { method: "POST", body: bytes, mode: "no-cors", keepalive: true }).catch(swallow);
  xhr("xhr-bytes", bytes);
  xhr("xhr-blob", new Blob([bytes]));
  xhr("xhr-text", payload);
  navigator.sendBeacon(url("beacon-bytes"), bytes);
  navigator.sendBeacon(url("beacon-blob"), new Blob([bytes]));
  navigator.sendBeacon(url("beacon-text"), payload);
})();
</script></body></html>`;

const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("cuerpo de un envío abortado a Clarity en Chromium real", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("entrega las categorías por fetch, XHR y sendBeacon, sin conectar con el destino", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
      response.end(request.url === "/" ? PAGE : "");
    });
    const fixturePort = await listen(fixture, servers);
    const reached: string[] = [];
    const proxy = createServer((request, response) => {
      reached.push(new URL(request.url ?? "").hostname);
      forward(request, response, fixturePort);
    });
    proxy.on("connect", (request, socket) => {
      reached.push(String(request.url));
      socket.destroy();
    });
    const proxyPort = await listen(proxy, servers);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      consentStage: true,
      consentNotice: true,
      clarityEvidence: true,
    });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    const delivered = Object.fromEntries(result.thirdPartyRequests.map((entry) =>
      [entry.hostname.split(".")[0], [entry.outcome, entry.documentedEndpoint, entry.attemptedCategories ?? null]]));
    const expected = ["blocked", "clarity_collect", ALL];
    expect(delivered).toEqual({
      "fetch-bytes": expected, "fetch-blob": expected, "fetch-keepalive": expected,
      "xhr-bytes": expected, "xhr-blob": expected, "xhr-text": expected,
      "beacon-bytes": expected, "beacon-blob": expected, "beacon-text": expected,
    });
    expect(reached.filter((host) => host.includes("clarity"))).toEqual([]);
    expect(JSON.stringify(result)).not.toContain(SECRET);
    expect(result.clarityEvidence).toHaveLength(3);
    expect(result.clarityEvidence![0]).toMatchObject({ method: "POST", trustedInputEvents: 0, clarityVersion: "0.7.0",
      noticeRelation: "before_notice_visible", noticeFirstVisibleMs: null });
    expect(result.clarityEvidence![0]!.url).toMatch(/^https:\/\/[a-z-]+\.clarity\.ms\/collect$/u);
    expect(result.clarityEvidence![0]!.bodyBytes).toBeGreaterThan(0);
    expect(isClarityEvidence(result.clarityEvidence)).toBe(true);
  });
});

function forward(request: IncomingMessage, response: ServerResponse, port: number): void {
  const target = new URL(request.url ?? "");
  request.pipe(httpRequest(
    { host: "127.0.0.1", port, method: request.method, path: `${target.pathname}${target.search}`, headers: request.headers },
    (upstream) => {
      response.writeHead(upstream.statusCode ?? 502, upstream.headers);
      upstream.pipe(response);
    },
  ));
}

function listen(server: Server, servers: Server[]): Promise<number> {
  servers.push(server);
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
}
