import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import {
  TRANSPARENCY_LIST_MARKERS,
  transparencyTestTcString,
  transparencyTestVendorList,
} from "./public-audit-v2-transparency-test-fixture.js";

/* Chromium real contra un servidor loopback a través de un proxy loopback: sin DNS ni red externa. */
const HOST = "scan-fixture.example.net";
const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div role="dialog" aria-label="Aviso de cookies" id="cookie-banner"><p>Usamos cookies. Nosotros y nuestros socios tratamos su dirección IP.</p><a href="/politica-de-cookies">Política de cookies</a><button id="fx-accept">Aceptar todo</button>
<button id="fx-configure">Configurar</button><button id="fx-partners">Ver nuestros socios</button></div><main><h1>Portada de prueba</h1></main>
<script>
document.getElementById("fx-accept").addEventListener("click", () => fetch("/pulsado-aceptar"));
document.getElementById("fx-configure").addEventListener("click", () => {
  const panel = document.createElement("div");
  panel.innerHTML = "<p>Nuestros socios usan:</p><ul><li>sus datos de navegación</li></ul><button id='fx-save'>Guardar y salir</button>";
  document.getElementById("cookie-banner").append(panel);
  panel.querySelector("button").addEventListener("click", () => fetch("/pulsado-guardar"));
  fetch("/abierto-configurar");
});
window.__tcfapi = (command, version, callback) => {
  if (command === "addEventListener") callback({ listenerId: 1, tcString: "${transparencyTestTcString([755, 756])}" }, true);
};
fetch("/cmp/vendor-list.json").then((response) => response.text());
</script></body></html>`;

// Basta que Playwright pueda arrancar su Chromium sin interfaz (en los worktrees solo está el `headless_shell`).
const chromiumLaunches = await chromium.launch().then(async (browser) => (await browser.close(), true), () => false);

describe.skipIf(!chromiumLaunches)("Transparencia en Chromium real", () => {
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

  it("lee la copia que carga el sitio, no pide nada más y no saca nada de ella", { timeout: 90_000 }, async () => {
    const requested: string[] = [];
    const fixturePort = await listen(createServer((request, response) => {
      requested.push(request.url ?? "");
      if (request.url === "/") return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PAGE);
      if (request.url === "/cmp/vendor-list.json") {
        return response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(transparencyTestVendorList()));
      }
      if (request.url === "/politica-de-cookies") {
        return response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(
          `<!doctype html><title>Cookies</title><h1>Cookies</h1><ul><li>Nuestros proveedores reciben el identificador del dispositivo.</li></ul><p>${"Texto de relleno. ".repeat(30)}</p>`);
      }
      return response.writeHead(404).end();
    }));
    const proxy = createServer((request, response) => {
      const url = new URL(request.url ?? "");
      const upstream = httpRequest(
        { host: "127.0.0.1", port: fixturePort, path: url.pathname, method: request.method, headers: request.headers },
        (answer) => { response.writeHead(answer.statusCode ?? 502, answer.headers); answer.pipe(response); },
      );
      request.pipe(upstream);
    });
    proxy.on("connect", (_request, socket) => socket.destroy());
    const proxyPort = await listen(proxy);
    const written = vi.spyOn(process.stderr, "write");
    const diagnostics: unknown[] = [];
    const common = {
      targetUrl: `http://${HOST}/`, proxyUrl: `http://127.0.0.1:${proxyPort}`, signal: new AbortController().signal,
      timeoutMs: 30_000, onDiagnostic: (diagnostic: unknown) => diagnostics.push(diagnostic),
    };

    const result = await observePublicAuditV2BeforeChoice({ ...common, transparency: true });

    expect(result.status).toBe("observed");
    expect(result.transparency?.declaration).toEqual({
      partnerCounts: { panel: null, tcfString: 2 },
      listStatus: "read",
      list: expect.objectContaining({ total: 2, withoutInformation: 0 }),
    });
    expect(Object.fromEntries(result.transparency!.signals.map(({ code, state }) => [code, state]))).toMatchObject({
      "TR-A1": "detected", "TR-A3": "not_detected", "TR-B1": "detected", "TR-C2": "detected",
    });
    expect(result.transparency?.declaredData?.sourcesRead).toEqual(["notice", "panel", "linked_text"]);
    expect(result.transparency?.declaredData?.items.map(({ code, sources }) => [code, sources])).toEqual([
      ["ip_address", ["notice"]], ["device_identifiers", ["linked_text"]], ["browsing_data", ["panel"]],
    ]);
    // El panel se abre para leerlo; no se pulsa «Aceptar» ni «Guardar».
    expect(requested).toContain("/abierto-configurar");
    expect(requested.filter((url) => url.startsWith("/pulsado-"))).toEqual([]);
    // Solo la petición de la propia página, una por carga: sin enlace a la política, `TR-A1` confirma con una segunda carga.
    expect(requested.filter((url) => url.includes("vendor-list"))).toHaveLength(3);
    const everything = JSON.stringify([result, diagnostics, written.mock.calls.map(([chunk]) => String(chunk))]);
    for (const marker of TRANSPARENCY_LIST_MARKERS) expect(everything).not.toContain(marker);
    written.mockRestore();

    const without = await observePublicAuditV2BeforeChoice(common);
    expect(without).not.toHaveProperty("transparency");
  });
});
