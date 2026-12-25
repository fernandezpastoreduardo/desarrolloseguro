import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";

/* Banco local: Chromium real contra un servidor loopback a través de un proxy loopback, sin DNS ni red externa. */
const HOST = "scan-fixture.example.net";
const FILLED = "background:#0a5;color:#fff;border:0;padding:12px 40px";
const LINKLIKE = "background:transparent;border:0;padding:0;text-decoration:underline";

const page = (rejectStyle: string, checked: string, privacy: string) => `<!doctype html><html lang="es"><head>
<meta charset="utf-8"><title>Fixture</title></head><body>
<div role="dialog" aria-label="Aviso de cookies" id="cookie-banner">
<p>Usamos cookies. Nosotros y nuestros 1.234 socios tratamos datos.</p>
<label><input type="checkbox" checked disabled> Necesarias</label>
<label><input type="checkbox" ${checked}> Marketing</label>
<label><input type="checkbox"> Estadísticas</label>
<button style="${FILLED}">Aceptar todo</button> <button style="${rejectStyle}">Rechazar todo</button>
<button>Ver nuestros 889 socios</button>
</div><main><h1>Portada</h1><a href="${privacy}">Política de privacidad</a></main></body></html>`;

const chromiumLaunches = await chromium.launch().then(async (browser) => (await browser.close(), true), () => false);

describe.skipIf(!chromiumLaunches)("Transparencia en Chromium real: banco local", () => {
  const servers: Server[] = [];
  afterEach(async () => {
    for (const server of servers.splice(0)) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
  const listen = async (server: Server) => {
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return (server.address() as AddressInfo).port;
  };

  const observe = async (html: string) => {
    const requested: string[] = [];
    const fixturePort = await listen(createServer((request, response) => {
      requested.push(request.url ?? "");
      if (request.url === "/") return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
      if (request.url === "/privacidad") {
        return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end("<p>Responsable: Fixture.</p>");
      }
      // Un enlace que nunca responde.
      if (request.url === "/colgado") return undefined;
      return response.writeHead(404).end();
    }));
    const proxy = createServer((request, response) => {
      const url = new URL(request.url ?? "");
      const upstream = httpRequest(
        { host: "127.0.0.1", port: fixturePort, path: url.pathname, method: request.method, headers: request.headers },
        (answer) => { response.writeHead(answer.statusCode ?? 502, answer.headers); answer.pipe(response); },
      );
      // Al cerrar el banco queda abierta la petición del enlace que nunca responde.
      upstream.on("error", () => response.destroy());
      request.pipe(upstream);
    });
    proxy.on("connect", (_request, socket) => socket.destroy());
    const proxyPort = await listen(proxy);
    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${HOST}/`, proxyUrl: `http://127.0.0.1:${proxyPort}`, signal: new AbortController().signal,
      timeoutMs: 30_000, transparency: true,
    });
    expect(result.status).toBe("observed");
    return {
      requested,
      states: Object.fromEntries(result.transparency!.signals.map(({ code, state }) => [code, state])),
      declaration: result.transparency!.declaration,
      thirdPartyRequests: result.thirdPartyRequests,
    };
  };

  it("detecta enlace roto, casilla premarcada y rechazo como texto, y lee el número del panel", { timeout: 120_000 }, async () => {
    const result = await observe(page(LINKLIKE, "checked", "/no-existe"));

    expect(result.states).toMatchObject({
      "TR-A1": "not_detected", "TR-A2": "detected", "TR-B1": "not_detected", "TR-B2": "detected", "TR-B3": "detected",
      "TR-B4": "not_detected", "TR-C1": "detected", "TR-D1": "not_measured", "TR-D2": "not_measured",
    });
    expect(result.declaration!.partnerCounts).toEqual({ panel: 889, tcfString: null });
    // La carga inicial y la de comparación (a los dos anchos cada una). Con «datos declarados» apagado no hay carga del panel.
    expect(result.requested.filter((url) => url === "/")).toHaveLength(2);
    expect(result.thirdPartyRequests).toEqual([]);
  });

  it("no detecta nada con botones iguales, sin premarcar y con la política accesible", { timeout: 120_000 }, async () => {
    const result = await observe(page(FILLED, "", "/privacidad"));

    expect(result.states).toMatchObject({
      "TR-A2": "not_detected", "TR-B2": "not_detected", "TR-B3": "not_detected",
    });
    // Sin diferencia en la carga inicial no hay nada que confirmar, y no se abre el panel: una sola carga.
    expect(result.requested.filter((url) => url === "/")).toHaveLength(1);
  });

  it("un enlace que no responde no tumba ni alarga apreciablemente la observación", { timeout: 120_000 }, async () => {
    const started = performance.now();
    await observe(page(FILLED, "", "/privacidad"));
    const baseline = performance.now() - started;
    const again = performance.now();
    const result = await observe(page(FILLED, "", "/colgado"));

    expect(result.states).toMatchObject({ "TR-A2": "not_measured", "TR-B2": "not_detected" });
    expect(performance.now() - again - baseline).toBeLessThan(12_000);
  });

  it.each([
    ["Protección de datos", "not_detected"],
    ["Aviso legal", "not_measured"],
    ["Contacto", "detected"],
  ])("con solo un enlace «%s», la política queda %s", { timeout: 120_000 }, async (text, state) => {
    const result = await observe(page(FILLED, "", "/privacidad").replace(
      '<a href="/privacidad">Política de privacidad</a>', `<a href="/info">${text}</a>`));

    expect(result.states["TR-A1"]).toBe(state);
  });
});
