import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { Browser } from "playwright";
import { chromium } from "playwright";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { collectPublicAuditV2PerformanceProfile } from "./public-audit-v2-performance-collector.js";
import { PERFORMANCE_COLLECTOR_PROFILES } from "./public-audit-v2-performance-collector-profiles.js";
import {
  createPlaywrightPerformanceSessionPort,
  launchPublicAuditV2PerformanceBrowser,
} from "./public-audit-v2-performance-collector-playwright.js";
import { PublicAuditV2PerformanceStageBudget } from "./public-audit-v2-performance-budget-stage.js";
import { createPerformanceBudgetLimits } from "./public-audit-v2-performance-budget-limits.js";
import type { PublicAuditV2PerformanceProfileResult } from "./public-audit-v2-performance-collector-types.js";

/*
 * Chromium real (Playwright, sin Docker) contra un fixture HTTP en loopback. El navegador sale solo por un proxy de
 * loopback que reenvía el hostname de prueba al servidor de fixtures (igual que el test de observación V2): así la
 * puerta de peticiones ve un hostname no IP. No hay red externa.
 */

const FIXTURE_HOST = "scan-fixture.example.net";
const PAYLOAD_BYTES = 400 * 1024;
const HEAVY_BYTES = 5_500_000;
const chromiumAvailable = existsSync(chromium.executablePath());

const FIXTURE_PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture rendimiento</title></head><body><main>
<h1>Portada de prueba</h1>
<div id="late" style="height:0"></div>
<p>Texto de prueba para pintar contenido visible en la primera pintura.</p>
<script src="/payload.js"></script>
<script>
  setTimeout(function () { document.getElementById("late").style.height = "120px"; }, 300);
  setTimeout(function () { var end = performance.now() + 200; while (performance.now() < end) {} }, 1200);
</script>
</main></body></html>`;

describe.skipIf(!chromiumAvailable)("colector de rendimiento V2 con Chromium real", () => {
  const servers: Server[] = [];
  const browsers: Browser[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await closeServer(server);
  });

  // El cierre de Chromium bajo carga de la suite completa supera el tiempo por defecto de un hook (10 s).
  afterAll(async () => {
    for (const browser of browsers.splice(0)) await browser.close().catch(() => undefined);
  }, 60_000);

  async function startFixture(): Promise<number> {
    const fixture = createServer((request, response) => {
      if (request.url === "/payload.js") {
        // Script de comentario grande: Chromium lee el cuerpo completo. Una imagen inválida se cancela al decodificar.
        const body = Buffer.concat([Buffer.from("/*"), Buffer.alloc(PAYLOAD_BYTES, 0x61), Buffer.from("*/")]);
        response.writeHead(200, { "content-type": "application/javascript", "content-length": String(body.length) });
        response.end(body);
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(FIXTURE_PAGE);
        return;
      }
      if (request.url === "/slow") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(FIXTURE_PAGE.replace("</main>", '<img src="/never.png" alt=""></main>'));
        return;
      }
      // Página pesada: ~5,5 MB de script, que a 1,6 Mbps tardan unos 27 s en descargarse (réplica a escala de heraldo.es).
      if (request.url === "/heavy") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(FIXTURE_PAGE.replace('src="/payload.js"', 'src="/heavy.js"'));
        return;
      }
      if (request.url === "/heavy.js") {
        const body = Buffer.concat([Buffer.from("/*"), Buffer.alloc(HEAVY_BYTES, 0x61), Buffer.from("*/")]);
        response.writeHead(200, { "content-type": "application/javascript", "content-length": String(body.length) });
        response.end(body);
        return;
      }
      // La imagen nunca responde: `load` no llega y el perfil se corta por tiempo.
      if (request.url === "/never.png") return;
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    return listen(fixture);
  }

  async function startProxy(fixturePort: number): Promise<number> {
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    return listen(proxy);
  }

  async function launch(proxyUrl: string): Promise<Browser> {
    const browser = await launchPublicAuditV2PerformanceBrowser({
      proxyUrl,
      launcher: (options) => chromium.launch(options),
    });
    browsers.push(browser);
    return browser;
  }

  async function measure(browser: Browser, profile: "mobile" | "desktop"): Promise<{ result: PublicAuditV2PerformanceProfileResult; elapsedMs: number }> {
    const settings = PERFORMANCE_COLLECTOR_PROFILES[profile];
    const clock = (): number => performance.now();
    const budget = new PublicAuditV2PerformanceStageBudget(createPerformanceBudgetLimits()).openProfile(profile, clock());
    const started = clock();
    const result = await collectPublicAuditV2PerformanceProfile({
      settings,
      targetUrl: `http://${FIXTURE_HOST}/`,
      sessions: createPlaywrightPerformanceSessionPort(browser),
      budget,
      now: clock,
    });
    return { result, elapsedMs: clock() - started };
  }

  it("mide el escritorio: entradas de paint, LCP, navegación, CLS y TBT, y cierra el contexto", { timeout: 90_000 }, async () => {
    const proxyPort = await startProxy(await startFixture());
    const browser = await launch(`http://127.0.0.1:${proxyPort}`);

    const { result } = await measure(browser, "desktop");

    expect(result.status).toBe("measured");
    if (result.status !== "measured") throw new Error(JSON.stringify(result));
    expect(result.throttling).toBe("none");
    expect(result.metrics.fcpMs).toBeGreaterThan(0);
    expect(result.metrics.lcpMs).toBeGreaterThan(0);
    expect(result.metrics.ttfbMs).toBeGreaterThan(0);
    expect(result.metrics.transferBytes).toBeGreaterThanOrEqual(PAYLOAD_BYTES);
    // Desplazamiento de diseño a los 300 ms y tarea larga de 200 ms a los 1 200 ms: ambos deben aparecer.
    expect(result.metrics.cls).toBeGreaterThan(0);
    expect(result.metrics.tbtMs).toBeGreaterThan(100);
    expect(result.metrics.tbtMs).toBeLessThan(260);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("aplica la limitación móvil: la carga tarda claramente más que en escritorio y el TTFB sube", { timeout: 120_000 }, async () => {
    const proxyPort = await startProxy(await startFixture());
    const browser = await launch(`http://127.0.0.1:${proxyPort}`);

    const desktop = await measure(browser, "desktop");
    const mobile = await measure(browser, "mobile");

    expect(desktop.result.status).toBe("measured");
    expect(mobile.result.status).toBe("measured");
    if (desktop.result.status !== "measured" || mobile.result.status !== "measured") throw new Error("medición incompleta");
    expect(mobile.result.throttling).toBe("mobile_slow_4g_cpu4x");
    // 400 KiB a 1 638 kbps tardan más de 2 s; el escritorio carga el mismo recurso casi al instante.
    expect(mobile.elapsedMs - desktop.elapsedMs).toBeGreaterThan(1_500);
    expect(mobile.result.metrics.ttfbMs).toBeGreaterThan(desktop.result.metrics.ttfbMs);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("al cortar por tiempo antes de load devuelve lo observado como parcial", { timeout: 60_000 }, async () => {
    const proxyPort = await startProxy(await startFixture());
    const browser = await launch(`http://127.0.0.1:${proxyPort}`);
    const clock = (): number => performance.now();
    const limits = createPerformanceBudgetLimits({ profileMaxElapsedMs: 8_000 });
    const budget = new PublicAuditV2PerformanceStageBudget(limits).openProfile("desktop", clock());

    const started = clock();
    const result = await collectPublicAuditV2PerformanceProfile({
      settings: PERFORMANCE_COLLECTOR_PROFILES.desktop,
      targetUrl: `http://${FIXTURE_HOST}/slow`,
      sessions: createPlaywrightPerformanceSessionPort(browser),
      budget,
      now: clock,
    });

    if (result.status !== "measured_partial") throw new Error(JSON.stringify(result));
    expect(result.metrics.fcpMs).toBeGreaterThan(0);
    expect(result.metrics.lcpMs).toBeGreaterThan(0);
    expect(result.metrics.cls).toBeGreaterThan(0);
    expect(result.metrics.transferBytes).toBeGreaterThanOrEqual(PAYLOAD_BYTES);
    expect(clock() - started).toBeLessThan(14_000);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("móvil: una descarga más lenta que el límite de escritorio se mide entera con su propio límite", { timeout: 90_000 }, async () => {
    const proxyPort = await startProxy(await startFixture());
    const browser = await launch(`http://127.0.0.1:${proxyPort}`);
    const clock = (): number => performance.now();
    // El límite de escritorio (20 s) no alcanza para la descarga (~27 s); el móvil usa el suyo (50 s).
    const limits = createPerformanceBudgetLimits({ profileMaxElapsedMs: 20_000, mobileMaxElapsedMs: 50_000 });
    const budget = new PublicAuditV2PerformanceStageBudget(limits).openProfile("mobile", clock());

    const started = clock();
    const result = await collectPublicAuditV2PerformanceProfile({
      settings: PERFORMANCE_COLLECTOR_PROFILES.mobile,
      targetUrl: `http://${FIXTURE_HOST}/heavy`,
      sessions: createPlaywrightPerformanceSessionPort(browser),
      budget,
      now: clock,
    });

    if (result.status !== "measured") throw new Error(JSON.stringify(result));
    expect(clock() - started).toBeGreaterThan(20_000);
    expect(result.metrics.transferBytes).toBeGreaterThanOrEqual(HEAVY_BYTES);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("móvil: peticiones que nunca acaban se cortan en el límite móvil y se publican como parcial", { timeout: 60_000 }, async () => {
    const proxyPort = await startProxy(await startFixture());
    const browser = await launch(`http://127.0.0.1:${proxyPort}`);
    const clock = (): number => performance.now();
    const limits = createPerformanceBudgetLimits({ profileMaxElapsedMs: 3_000, mobileMaxElapsedMs: 9_000 });
    const budget = new PublicAuditV2PerformanceStageBudget(limits).openProfile("mobile", clock());

    const started = clock();
    const result = await collectPublicAuditV2PerformanceProfile({
      settings: PERFORMANCE_COLLECTOR_PROFILES.mobile,
      targetUrl: `http://${FIXTURE_HOST}/slow`,
      sessions: createPlaywrightPerformanceSessionPort(browser),
      budget,
      now: clock,
    });

    if (result.status !== "measured_partial") throw new Error(JSON.stringify(result));
    const elapsed = clock() - started;
    expect(elapsed).toBeGreaterThanOrEqual(8_900);
    expect(elapsed).toBeLessThan(16_000);
    expect(browser.contexts()).toHaveLength(0);
  });

  it("un fallo de navegación produce not_measured_failed y cierra el contexto igualmente", { timeout: 60_000 }, async () => {
    const deadProxyPort = await listenAndRelease();
    const browser = await launch(`http://127.0.0.1:${deadProxyPort}`);

    const { result } = await measure(browser, "desktop");

    expect(result).toMatchObject({ status: "not_measured_failed", failureCode: "navigation_failed" });
    expect(browser.contexts()).toHaveLength(0);
  });
});

function forwardThroughProxy(request: IncomingMessage, response: ServerResponse, fixturePort: number): void {
  const target = new URL(request.url ?? "");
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

/** Puerto de loopback libre que ya no escucha: un proxy que no responde provoca el fallo de navegación. */
async function listenAndRelease(): Promise<number> {
  const probe = createServer();
  const port = await listen(probe);
  await closeServer(probe);
  return port;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
    // La petición que nunca responde mantiene una conexión abierta.
    server.closeAllConnections();
  });
}
