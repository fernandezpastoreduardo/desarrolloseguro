import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { runPublicAuditV2NoticeTwoLoads } from "./public-audit-v2-notice-two-loads.js";
import { toAbsenceEvidenceFacts } from "./public-audit-v2-notice-two-loads-compare.js";
import type { LunaVisionLoadCaptureResultV1 } from "./public-audit-luna-vision-capture-v1.js";
import { captureIdsForLunaVisionLoadV1, readLunaVisionJpegDimensionsV1 } from "@desarrolloseguro/core";

/*
 * Chromium real en loopback, a través de un proxy de egreso loopback que reenvía al servidor de fixtures (igual que la
 * prueba de observación). Cada caso ejecuta las dos cargas reales y comprueba el resultado final. Los textos, cookies y
 * URLs de prueba no deben aparecer en la salida.
 */
const FIXTURE_HOST = "scan-fixture.example.net";
const SECRET_COOKIE = "ds-secret-cookie-value-5d1e";
const SECRET_TEXT = "ds-secret-page-text-8c42";
const BANNER_HTML = `<div id="cookie-banner" class="cookie-notice" role="dialog"><p>${SECRET_TEXT}</p><button>Rechazar todo</button><button>Aceptar</button></div>`;
const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("public audit V2 notice two loads (Chromium real, loopback)", () => {
  const servers: Server[] = [];
  const openSockets: Socket[] = [];

  afterEach(async () => {
    for (const socket of openSockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) await closeServer(server);
  });

  /** Sirve la página en el fixture y devuelve la URL del proxy de egreso. */
  async function egressTo(handler: (request: IncomingMessage, response: ServerResponse) => void): Promise<string> {
    const fixture = createServer(handler);
    trackConnections(fixture, openSockets);
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort));
    proxy.on("connect", (_request, socket) => socket.destroy());
    trackConnections(proxy, openSockets);
    servers.push(proxy);
    return `http://127.0.0.1:${await listen(proxy)}`;
  }

  it("captures six Luna visual JPEG (three per load) through the real observation when enabled (LV2)", { timeout: 120_000 }, async () => {
    const proxyUrl = await egressTo(htmlPage(`<main><h1>Portada</h1>${BANNER_HTML}</main>`, `_ga=GA1.2.${SECRET_COOKIE}; Path=/`));
    const captured: { load: string; result: LunaVisionLoadCaptureResultV1 }[] = [];

    await runPublicAuditV2NoticeTwoLoads({
      enabled: true,
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl,
      signal: new AbortController().signal,
      observe: (options) => observePublicAuditV2BeforeChoice({ ...options, timeoutMs: 60_000 }),
      lunaVisionCapture: {
        enabled: true,
        onResult: (load, result) => captured.push({ load, result }),
      },
    });

    expect(captured.map((entry) => entry.load).sort()).toEqual(["load1", "load2"]);
    for (const entry of captured) {
      expect(JSON.stringify(entry.result.failures)).toBe("[]");
      expect(entry.result.status).toBe("complete");
      expect(entry.result.captures.map((capture) => capture.captureId)).toEqual(
        captureIdsForLunaVisionLoadV1(entry.load as "load1" | "load2"),
      );
      for (const capture of entry.result.captures) {
        const dimensions = readLunaVisionJpegDimensionsV1(new Uint8Array(Buffer.from(capture.imageJpeg.split(",")[1], "base64")));
        expect(dimensions.width).toBeGreaterThanOrEqual(1000);
        expect(dimensions.width).toBeLessThanOrEqual(1048);
        // Sin metadatos: la captura JPEG de Chromium no lleva bloque EXIF.
        expect(Buffer.from(capture.imageJpeg.split(",")[1], "base64").includes("Exif")).toBe(false);
      }
    }
    expect(JSON.stringify(captured)).not.toMatch(new RegExp(`${SECRET_COOKIE}|${FIXTURE_HOST}`, "u"));
  });

  function htmlPage(body: string, cookie?: string): (request: IncomingMessage, response: ServerResponse) => void {
    return (request, response) => {
      if (request.url !== "/") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        ...(cookie === undefined ? {} : { "set-cookie": cookie }),
      });
      response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>${body}</body></html>`);
    };
  }

  function runWithBrowsers(proxyUrl: string, launches: { count: number }) {
    const launcher: BrowserLauncher = (options) => {
      launches.count += 1;
      return chromium.launch(options);
    };
    return runPublicAuditV2NoticeTwoLoads({
      enabled: true,
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl,
      signal: new AbortController().signal,
      observe: (options) => observePublicAuditV2BeforeChoice({ ...options, launcher, timeoutMs: 60_000 }),
    });
  }

  it("accredits the measurement with a banner and an analytics cookie: concordant loads, recognized installation", { timeout: 120_000 }, async () => {
    const proxyUrl = await egressTo(htmlPage(`<main><h1>Portada</h1>${BANNER_HTML}</main>`, `_ga=GA1.2.${SECRET_COOKIE}; Path=/`));
    const launches = { count: 0 };

    const result = await runWithBrowsers(proxyUrl, launches);

    expect(launches.count).toBe(2);
    expect(result.status).toBe("measured");
    expect(result.deterministic).not.toBe("absent_untruncated");
    expect(result.deterministic).not.toBe("discordant_loads");
    expect(result.facts).toMatchObject({
      cleanProfile: true,
      completeObservation: true,
      loadsConcordant: true,
      declaredLocation: true,
      publishableEvidence: true,
      nonExemptCookiesBeforeChoice: 1,
    });
    expect(toAbsenceEvidenceFacts(result)?.nonExemptCookiesBeforeChoice).toBe(1);
    expect(JSON.stringify(result)).not.toMatch(new RegExp(`${SECRET_COOKIE}|${SECRET_TEXT}|${FIXTURE_HOST}`, "u"));
  });

  it("reports an absent notice with an analytics cookie installed before choice (E3 and E4 accredited)", { timeout: 120_000 }, async () => {
    const proxyUrl = await egressTo(htmlPage("<main><h1>Portada sin aviso</h1></main>", `_ga=GA1.2.${SECRET_COOKIE}; Path=/`));

    const result = await runWithBrowsers(proxyUrl, { count: 0 });

    expect(result.status).toBe("measured");
    expect(result.deterministic).toBe("absent_untruncated");
    expect(result.loads.every((load) => load.measured)).toBe(true);
    expect(toAbsenceEvidenceFacts(result)).toEqual({
      cleanProfile: true,
      completeObservation: true,
      loadsConcordant: true,
      declaredLocation: true,
      publishableEvidence: true,
      nonExemptCookiesBeforeChoice: 1,
    });
  });

  it("counts zero non-exempt installations when only technical cookies are set", { timeout: 120_000 }, async () => {
    const proxyUrl = await egressTo(htmlPage("<main><h1>Portada técnica</h1></main>", `PHPSESSID=${SECRET_COOKIE}; Path=/`));

    const result = await runWithBrowsers(proxyUrl, { count: 0 });

    expect(result.status).toBe("measured");
    expect(result.deterministic).toBe("absent_untruncated");
    expect(result.facts.nonExemptCookiesBeforeChoice).toBe(0);
    expect(result.facts.loadsConcordant).toBe(true);
  });

  it("declares discordant_loads when the first load shows a banner and the second one does not", { timeout: 120_000 }, async () => {
    // El servidor alterna: la primera petición de la portada lleva aviso y la segunda no. Las dos cargas son independientes,
    // así que una de ellas verá el aviso y la otra no: el estado determinista no puede concordar.
    let served = 0;
    const proxyUrl = await egressTo((request, response) => {
      served = request.url === "/" ? served + 1 : served;
      htmlPage(served % 2 === 1 ? `<main>${BANNER_HTML}</main>` : "<main><h1>Sin aviso</h1></main>", `_ga=GA1.2.${SECRET_COOKIE}; Path=/`)(request, response);
    });

    const result = await runWithBrowsers(proxyUrl, { count: 0 });

    expect(result.status).toBe("discordant_loads");
    expect(result.deterministic).toBe("discordant_loads");
    expect(result.facts.loadsConcordant).toBe(false);
    expect(toAbsenceEvidenceFacts(result)?.loadsConcordant).toBe(false);
  });

  it("marks the observation incomplete when the tree is truncated, and never declares absence", { timeout: 120_000 }, async () => {
    const links = Array.from({ length: 2_500 }, (_, index) => `<a href="/p${index}">Enlace ${index}</a>`).join("");
    const proxyUrl = await egressTo(htmlPage(`<main>${links}</main>`, `_ga=GA1.2.${SECRET_COOKIE}; Path=/`));

    const result = await runWithBrowsers(proxyUrl, { count: 0 });

    expect(result.status).toBe("measured");
    expect(result.deterministic).toBe("not_evaluable_truncated");
    expect(result.facts.completeObservation).toBe(false);
    expect(toAbsenceEvidenceFacts(result)?.completeObservation).toBe(false);
  });
});

function trackConnections(server: Server, sockets: Socket[]): void {
  server.on("connection", (socket) => sockets.push(socket));
}

/** Proxy HTTP mínimo: reenvía la petición absoluta al servidor de fixtures. */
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

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
