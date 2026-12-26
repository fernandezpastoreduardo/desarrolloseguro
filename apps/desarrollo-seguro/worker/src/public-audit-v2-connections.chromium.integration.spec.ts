/**
 * Conexiones anteriores a la elección en Chromium real: envío bloqueado a tercero y al propio host, gzip y beacon. Nada
 * sale a la red: la puerta aborta los POST y el proxy de prueba solo conoce el servidor local.
 */
import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "playwright";
import { afterEach, describe, expect, it } from "vitest";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";

const FIXTURE_HOST = "scan-fixture.example.net";
const SECRET = "ds-secret-visitor-value-9913";

const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head>
<body><main><h1>Portada de prueba</h1></main><script>
(async () => {
  const gzip = async (text) => new Uint8Array(await new Response(
    new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  const swallow = () => undefined;
  navigator.sendBeacon("http://beacon.example.org/b", JSON.stringify({ client_id: "${SECRET}" }));
  fetch("http://zip.example.org/z", { method: "POST", body: await gzip('{"sid":"${SECRET}"}'), mode: "no-cors" }).catch(swallow);
  fetch("/own", { method: "POST", body: new URLSearchParams({ uid: "${SECRET}" }) }).catch(swallow);
})();
</script></body></html>`;

const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("conexiones anteriores a la elección en Chromium real", () => {
  const servers: Server[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("registra los envíos bloqueados, también el propio, sin publicar valores", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      response.writeHead(request.url === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
      response.end(request.url === "/" ? PAGE : "");
    });
    const fixturePort = await listen(fixture, servers);
    const reached: string[] = [];
    const proxy = createServer((request, response) => {
      reached.push(`${request.method} ${new URL(request.url ?? "").hostname}`);
      forward(request, response, fixturePort);
    });
    proxy.on("connect", (_request, socket) => socket.destroy());
    const proxyPort = await listen(proxy, servers);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      consentStage: true,
      timeoutMs: 30_000,
    });

    const posts = result.beforeChoiceConnections?.rows.filter(({ method }) => method === "POST")
      .map(({ hostname, party, outcome, identifiers, contentStatus }) =>
        ({ hostname, party, outcome, identifiers, contentStatus })).sort((a, b) => a.hostname.localeCompare(b.hostname));
    const blocked = { outcome: "blocked", contentStatus: "decoded" };
    expect(posts).toEqual([
      { hostname: "beacon.example.org", party: "third", identifiers: ["user"], ...blocked },
      { hostname: FIXTURE_HOST, party: "own", identifiers: ["user"], ...blocked },
      { hostname: "zip.example.org", party: "third", identifiers: ["session"], ...blocked },
    ]);
    expect(reached.filter((entry) => entry.startsWith("POST"))).toEqual([]);
    expect(JSON.stringify(result)).not.toContain(SECRET);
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
