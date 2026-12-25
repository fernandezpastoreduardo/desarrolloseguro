import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import type { AddressInfo, Server as NetServer, Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import {
  observePublicAuditV2BeforeChoice,
  type BrowserLauncher,
  type PublicAuditV2BrowserObservationDiagnostic,
} from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2CookielessDiagnostic } from "./public-audit-v2-cookieless-measurement.js";
import {
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import { randomUUID } from "node:crypto";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import { runPublicAuditV2BrowserExecutor } from "./public-audit-v2-browser-executor-entrypoint.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import { PublicAuditV2BrowserRunFailedError, serializePublicAuditV2BrowserRunInput } from "./public-audit-v2-browser-run-contract.js";
import { answerPublicAuditV2BrowserRequest } from "./runtime-coordinator-public-audit-v2-browser.js";
import { COOKIELESS_AUX_MAX_REQUESTS } from "./public-audit-v2-cookieless-aux-budget.js";

vi.mock("./public-audit-v2-identifier-purpose-rules-table.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./public-audit-v2-identifier-purpose-rules-table.js")>()),
  IDENTIFIER_PURPOSE_RULES: (await import("./public-audit-v2-identifier-rules-test-fixture.js")).TEST_IDENTIFIER_PURPOSE_RULES,
}));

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
const ANALYTICS_HOST = "www.google-analytics.com";
/**
 * Google Analytics por http en Chromium real: `www.google-analytics.com` está en la lista HSTS precargada. Chromium
 * convierte la petición http en una redirección interna (307 con `non-authoritative-reason: HSTS`) que no sale a la red,
 * y la petición https resultante llega al proxy por CONNECT. Ese CONNECT se tuneliza a un servidor TLS con certificado
 * efímero autofirmado; el navegador acepta ese certificado solo en estas pruebas (`--ignore-certificate-errors`).
 * Especificación: agentic-guidelines/desarrollo-seguro/public-audit-v2-browser-observation.md (laboratorio HTTPS).
 */
const VISITOR_VALUE = "ds-visitor-id-30411";
const chromiumAvailable = existsSync(chromium.executablePath());
/** Certificado efímero autofirmado para el host de Google Analytics (laboratorio HTTPS, ver la especificación). */
const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: (hostname?: string) => { certificate: string; privateKey: string } };

describe.skipIf(!chromiumAvailable)("public audit V2 browser observation Chromium integration", () => {
  const servers: NetServer[] = [];
  /** Conexiones que los proxies de prueba dejan abiertas a propósito: se destruyen antes de cerrar los servidores. */
  const openSockets: Socket[] = [];
  /** Lanzador de las pruebas con el certificado efímero del laboratorio HTTPS: solo aquí se aceptan certificados autofirmados. */
  const launchTrustingFixtureCertificate = (options: Parameters<BrowserLauncher>[0]) =>
    chromium.launch({ ...options, args: [...options.args, "--ignore-certificate-errors"] });

  /**
   * Proxy de prueba para Google Analytics: `CONNECT` solo hacia `www.google-analytics.com:443`, tuneliza ese socket a un
   * servidor TLS con certificado efímero que reenvía al servidor de fixtures. Cualquier otro `CONNECT` se destruye.
   */
  function startAnalyticsTunnelProxy(fixturePort: number, proxiedHostnames: string[]): NetServer {
    const tls = createEphemeralHttpsFixture(ANALYTICS_HOST);
    const tlsServer: HttpsServer = createHttpsServer({ key: tls.privateKey, cert: tls.certificate }, (request, response) =>
      forwardThroughProxy(request, response, fixturePort, proxiedHostnames),
    );
    servers.push(tlsServer);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (request, socket: Socket, head: Buffer) => {
      if (request.url !== `${ANALYTICS_HOST}:443`) {
        socket.destroy();
        return;
      }
      openSockets.push(socket);
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) socket.unshift(head);
      tlsServer.emit("connection", socket);
    });
    servers.push(proxy);
    return proxy;
  }

  afterEach(async () => {
    for (const socket of openSockets.splice(0)) socket.destroy();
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
      timeoutMs: 30_000,
    });

    expect(result.failureCode).toBeNull();
    expect(result.status).toBe("observed");
    expect(result.pageLoad).toBe("complete");
    expect(result.pendingRequestCount).toBe(0);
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

  it("explains an incomplete load: a 429 with Retry-After is named by status, and a never-ending third party by host and age", { timeout: 60_000 }, async () => {
    for (const scenario of ["status_429", "hung_third_party", "hung_own_site"] as const) {
      const fixture = createServer((request, response) => {
        if (request.url === "/") {
          if (scenario === "status_429") {
            response.writeHead(429, { "content-type": "text/html; charset=utf-8", "retry-after": "7" });
            response.end("<!doctype html><title>Demasiadas peticiones</title><p>Espera</p>");
            return;
          }
          response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
          const scriptHost = scenario === "hung_own_site" ? FIXTURE_HOST : TRACKER_HOST;
          response.end(`<!doctype html><title>Fixture</title><main><h1>Portada</h1></main><script src="http://${scriptHost}/never.js" async></script>`);
          return;
        }
        // La petición del script no responde nunca: queda abierta hasta que el servidor se cierra.
      });
      servers.push(fixture);
      trackConnections(fixture, openSockets);
      const fixturePort = await listen(fixture);
      const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
      proxy.on("connect", (_request, socket) => socket.destroy());
      servers.push(proxy);
      trackConnections(proxy, openSockets);
      const proxyPort = await listen(proxy);
      const diagnostics: PublicAuditV2BrowserObservationDiagnostic[] = [];

      const result = await observePublicAuditV2BeforeChoice({
        targetUrl: `http://${FIXTURE_HOST}/`,
        proxyUrl: `http://127.0.0.1:${proxyPort}`,
        signal: new AbortController().signal,
        launcher: (options) => chromium.launch(options),
        timeoutMs: 6_000,
        quietWindowMs: 300,
        quietMaxWaitMs: 2_000,
        hungThirdPartyAfterMs: 1_500,
        diagnosePendingHosts: true,
        onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
      });

      expect(result.pageLoad).toBe("incomplete");
      const detail = diagnostics.find((item) => item.pageLoad === "incomplete")?.loadDetail;
      if (scenario === "status_429") {
        expect(detail).toMatchObject({ statusCode: 429, retryAfterSeconds: 7, loadOutcome: "loaded", quiet: "complete", pending: [] });
      } else if (scenario === "hung_own_site") {
        // Si lo que no responde es del propio sitio, no es «tercero colgado»: sigue siendo carga incompleta por presupuesto.
        expect(result.loadHungThirdParty).toBeUndefined();
        expect(detail).toMatchObject({ loadOutcome: "load_timeout" });
      } else {
        // Un script asíncrono de terceros que no responde impide `load`: con el documento cargado se da por «tercero colgado»
        // tras el tiempo configurado, sin agotar el presupuesto.
        expect(detail).toMatchObject({ statusCode: 200, loadOutcome: "third_party_hung", quiet: null, hungThirdParty: true });
        expect(result.loadHungThirdParty).toEqual([TRACKER_HOST]);
        expect(detail?.elapsedMs).toBeLessThan(5_000);
        expect(detail?.pending).toEqual([expect.objectContaining({ hostname: TRACKER_HOST, resourceType: "script" })]);
        expect(detail?.pending[0]?.ageMs).toBeGreaterThanOrEqual(1_500);
      }
      for (const socket of openSockets.splice(0)) socket.destroy();
      for (const server of servers.splice(0)) await closeServer(server);
    }
  });

  it("reads a storage key the page writes shortly after the quiet window, instead of depending on the instant of the read", { timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><title>Fixture</title><main><h1>Portada</h1></main>
<script>window.addEventListener("load", () => setTimeout(() => localStorage.setItem("late-theme", "light"), 400));</script>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      quietWindowMs: 300,
    });

    expect(result.status).toBe("observed");
    expect(result.webStorage).toEqual(expect.arrayContaining([{ storageKind: "local_storage", keyName: "late-theme", hostname: FIXTURE_HOST }]));
  });

  it("reads the visible legitimate-interest panel before any choice only when requested, through the real browser and the proxy", { timeout: 90_000 }, async () => {
    const PANEL_PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<div><p>Interés legítimo: medición de audiencia</p><input type="checkbox" aria-label="Activar" checked></div>
<div><p>Interés legítimo: personalización</p><label><input type="checkbox"> Me opongo</label></div>
</main></body></html>`;
    const fixture = createServer((request, response) => {
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(PANEL_PAGE);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const common = {
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options: Parameters<BrowserLauncher>[0]) => chromium.launch(options),
      timeoutMs: 30_000,
    };

    const withFlag = await observePublicAuditV2BeforeChoice({ ...common, legitimateInterestOptions: true });
    expect(withFlag.status).toBe("observed");
    // «Me opongo» sin marcar significa que no hay oposición ejercida: el interés legítimo queda activo.
    expect(withFlag.legitimateInterestOptions).toEqual({
      status: "measured",
      options: [
        { semantics: "direct", state: "active" },
        { semantics: "inverted", state: "active" },
      ],
    });

    const withoutFlag = await observePublicAuditV2BeforeChoice(common);
    expect(withoutFlag.status).toBe("observed");
    expect(withoutFlag).not.toHaveProperty("legitimateInterestOptions");
  });

  it("captures the notice snapshot and the control nodes before any choice only when the consent stage is requested, in real Chromium", { timeout: 90_000 }, async () => {
    const CONSENT_PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<div id="ds-cookie-notice" role="dialog" aria-modal="true"><p>Usamos cookies para mejorar tu experiencia.</p><button>Rechazar</button><button>Configurar</button></div>
</main></body></html>`;
    const fixture = createServer((request, response) => {
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(CONSENT_PAGE);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const common = {
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options: Parameters<BrowserLauncher>[0]) => chromium.launch(options),
      timeoutMs: 30_000,
    };

    const withFlag = await observePublicAuditV2BeforeChoice({ ...common, consentStage: true });
    expect(withFlag.status).toBe("observed");
    expect(withFlag.consentStageCapture).toBeDefined();
    const capture = withFlag.consentStageCapture;
    if (capture === undefined || !("snapshot" in capture)) throw new Error("expected a consent stage capture");
    expect(capture.snapshot.truncation).toBeNull();
    expect(capture.controlNodes.map(({ role, text }) => ({ role, text })))
      .toEqual(expect.arrayContaining([{ role: "button", text: "Rechazar" }, { role: "button", text: "Configurar" }]));
    // Botones sin identificador DOM dentro de un diálogo de cookies: tienen contexto (Q13).
    expect(capture.controlNodes.every(({ consentContainer }) => consentContainer === true)).toBe(true);

    const withoutFlag = await observePublicAuditV2BeforeChoice(common);
    expect(withoutFlag.status).toBe("observed");
    expect(withoutFlag).not.toHaveProperty("consentStageCapture");
  });

  it("collects the http(s) links of the rendered home page with their location, without query or fragment, in real Chromium", { timeout: 90_000 }, async () => {
    const LINKS_PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main>
<div id="ds-cookie-notice" role="dialog" aria-modal="true"><p>Usamos cookies.</p><a href="/politica-cookies?sesion=1#detalle">Política de cookies</a></div>
<a href="/contacto">Contacto</a><a href="mailto:hola@example.org">Escribenos</a>
</main><footer><a href="/aviso-legal">Aviso legal</a></footer></body></html>`;
    const fixture = createServer((request, response) => {
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(LINKS_PAGE);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const observation = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options: Parameters<BrowserLauncher>[0]) => chromium.launch(options),
      timeoutMs: 30_000,
      consentStage: true,
    });
    expect(observation.status).toBe("observed");
    const capture = observation.consentStageCapture;
    if (capture === undefined || !("snapshot" in capture)) throw new Error("expected a consent stage capture");
    expect(capture.policyLinks).toEqual(expect.arrayContaining([
      { href: `http://${FIXTURE_HOST}/politica-cookies`, text: "Política de cookies", location: "notice" },
      { href: `http://${FIXTURE_HOST}/contacto`, text: "Contacto", location: "other" },
      { href: `http://${FIXTURE_HOST}/aviso-legal`, text: "Aviso legal", location: "footer" },
    ]));
    expect(capture.policyLinks?.some(({ href }) => href.startsWith("mailto:"))).toBe(false);
    expect(capture.policyLinks?.every(({ href }) => !href.includes("?") && !href.includes("#"))).toBe(true);
  });

  it("fails with navigation_timeout when the proxy accepts the request and never answers, with a closed internal cause only", { timeout: 60_000 }, async () => {
    const silentProxy = createServer(() => undefined);
    servers.push(silentProxy);
    trackConnections(silentProxy, openSockets);
    const proxyPort = await listen(silentProxy);
    const diagnostics: PublicAuditV2BrowserObservationDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 5_000,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });

    expect(result).toMatchObject({ status: "failed", failureCode: "navigation_timeout", pageLoad: null, pendingRequestCount: null });
    expect(result).toMatchObject({ cookies: [], webStorage: [], thirdPartyRequests: [] });
    // La causa interna depende de si gana el plazo total o el de navegación de Playwright: ambas son válidas.
    expect(diagnostics).toEqual([expect.objectContaining({ stage: "observe", pageLoad: null, pendingRequestCount: null })]);
    const causeCode = diagnostics[0]?.causeCode;
    expect(["navigation_deadline_exceeded", "navigation_timeout_without_headers"]).toContain(causeCode);
    // La causa interna nunca sale en el resultado observado.
    expect(JSON.stringify(result)).not.toContain(causeCode!);
  });

  it("assembles the report when a third-party request fired after the load was at rest is still unanswered at the end of the observation", { timeout: 90_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      // La baliza sale 2,5 s después de `load`: fuera de la ventana de reposo (1 s) y dentro de la espera de 5 s del aviso.
      response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>addEventListener("load", () => setTimeout(() => { new Image().src = "http://${TRACKER_HOST}/beacon.gif"; }, 2500));</script></main></body></html>`);
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => {
      // El tercero recibe la baliza y nunca responde.
      if (new URL(request.url ?? "").hostname === TRACKER_HOST) return;
      forwardThroughProxy(request, response, fixturePort, proxiedHostnames);
    });
    servers.push(proxy);
    trackConnections(proxy, openSockets);
    const proxyPort = await listen(proxy);

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 30_000,
      consentStage: true,
    });

    // Es la observación real que produce el fallo: carga completa y una petición todavía sin respuesta.
    expect(result).toMatchObject({ status: "observed", pageLoad: "complete", pendingRequestCount: 0 });
    expect(result.thirdPartyRequests).toEqual([expect.objectContaining({ hostname: TRACKER_HOST, outcome: "pending" })]);

    const browser = annotateBrowserObservationWithRecognition(result, FIXTURE_HOST, createDefaultPublicAuditTrackerCatalogV2());
    const observedAt = result.observedAt;
    const { captureFacts } = assemblePublicAuditBaselineAggregateV2({
      capture: {
        analysisId: randomUUID(), runId: randomUUID(), requestId: randomUUID(), requestedHostname: FIXTURE_HOST, observedAt,
        dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
        tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
        http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
        headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
        browser,
      },
      reportId: randomUUID(), createId: randomUUID,
      startedAt: new Date(Date.parse(observedAt) - 1_000).toISOString(), completedAt: observedAt,
    });
    expect(captureFacts.branches[0]!.phases[0]).toMatchObject({ browserLoadComplete: false });
  });

  it("reports an incomplete load when the document answers 200 but a third-party image never answers, with cookies and storage as observed",{ timeout: 60_000 }, async () => {
    const fixture = createServer((request, response) => {
      if (request.url !== "/") {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "set-cookie": `ds_public_session=${SECRET_COOKIE}; Path=/; HttpOnly; SameSite=Lax`,
      });
      response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>localStorage.setItem("ds_public_key", "${SECRET_STORAGE}");</script>
<img alt="" src="http://${TRACKER_HOST}/hang.gif?uid=${SECRET_QUERY}"></main></body></html>`);
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => {
      const target = new URL(request.url ?? "");
      // El proxy recibe la petición de la imagen y nunca responde: la portada no llega a `load`.
      if (target.hostname === TRACKER_HOST) {
        proxiedHostnames.push(target.hostname);
        return;
      }
      forwardThroughProxy(request, response, fixturePort, proxiedHostnames);
    });
    servers.push(proxy);
    trackConnections(proxy, openSockets);
    const proxyPort = await listen(proxy);
    const diagnostics: PublicAuditV2BrowserObservationDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch(options),
      timeoutMs: 4_000,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });

    expect(result).toMatchObject({ status: "observed", failureCode: null, pageLoad: "incomplete" });
    expect(result.pendingRequestCount).toBeGreaterThan(0);
    expect(result.thirdPartyRequests).toEqual(expect.arrayContaining([
      expect.objectContaining({ hostname: TRACKER_HOST, outcome: "pending" }),
    ]));
    expect(result.cookies).toEqual([
      expect.objectContaining({ name: "ds_public_session", domain: FIXTURE_HOST, httpOnly: true }),
    ]);
    expect(result.webStorage).toEqual(expect.arrayContaining([
      { storageKind: "local_storage", keyName: "ds_public_key", hostname: FIXTURE_HOST },
    ]));
    expect(diagnostics).toEqual([expect.objectContaining({ stage: "observe", pageLoad: "incomplete", pendingRequestCount: result.pendingRequestCount, causeCode: null })]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(SECRET_COOKIE);
    expect(serialized).not.toContain(SECRET_STORAGE);
    expect(serialized).not.toContain(SECRET_QUERY);
  });

  /** Observa una portada que guarda `storedValue` en localStorage y envía `sentValue` a un proveedor catalogado. */
  async function observeCookieless(options: {
    storedValue: string;
    sentValue: string;
    cookieless: boolean;
    writeOnlyOnReload?: boolean;
    analytics?: { host: string; path: string; param: string };
  }) {
    const analytics = options.analytics ?? { host: ANALYTICS_HOST, path: "/g/collect", param: "cid" };
    const sendUrl = `http://${analytics.host}${analytics.path}?${analytics.param}=${options.sentValue}`;
    // Por defecto la primera carga guarda el valor y lo envía. Con `writeOnlyOnReload`, solo la recarga lo escribe y lo envía.
    const body = options.writeOnlyOnReload
      ? `<script>if (performance.getEntriesByType("navigation")[0].type === "reload") { localStorage.setItem("ds_visitor", "${options.storedValue}"); new Image().src = "${sendUrl}"; }</script>`
      : `<script>localStorage.setItem("ds_visitor", "${options.storedValue}");</script>
<img alt="" src="${sendUrl}">`;
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith(analytics.path)) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
${body}</main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = startAnalyticsTunnelProxy(fixturePort, proxiedHostnames);
    const proxyPort = await listen(proxy);
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: launchTrustingFixtureCertificate,
      timeoutMs: 30_000,
      ...(options.cookieless
        ? {
            cookieless: {
              catalog: createDefaultPublicAuditTrackerCatalogV2(),
              writeDiagnostic: (diagnostic: PublicAuditV2CookielessDiagnostic) => diagnostics.push(diagnostic),
            },
          }
        : {}),
    });
    return { result, diagnostics, proxiedHostnames };
  }

  it("measures, with the cookieless option, a completed provider request that sends a stored identifier, without leaking it", { timeout: 60_000 }, async () => {
    const { result, diagnostics, proxiedHostnames } = await observeCookieless({ storedValue: VISITOR_VALUE, sentValue: VISITOR_VALUE, cookieless: true });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result.cookielessIdentifier).toEqual({
      status: "measured",
      completedProofs: ["stored", "repeated"],
      providers: [{ providerId: "google-analytics", proof: "stored" }],
    });
    expect(result.thirdPartyRequests).toEqual([
      { hostname: ANALYTICS_HOST, resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ]);
    expect(proxiedHostnames).toEqual(expect.arrayContaining([ANALYTICS_HOST]));
    expect(diagnostics).toEqual([]);
    const serialized = JSON.stringify({ result, diagnostics });
    expect(serialized).not.toContain(VISITOR_VALUE);
    expect(serialized).not.toContain("uid");
  });

  it("does not prove storage for a value that only the reload writes and sends, because it was not stored before that request", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeCookieless({ storedValue: VISITOR_VALUE, sentValue: VISITOR_VALUE, cookieless: true, writeOnlyOnReload: true });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(diagnostics).toEqual([]);
    expect(JSON.stringify(result)).not.toContain(VISITOR_VALUE);
  });

  it("publishes no provider when the identifier sent to the provider does not match any stored value", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeCookieless({ storedValue: VISITOR_VALUE, sentValue: "ds-sent-other-77", cookieless: true });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(diagnostics).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("ds-sent-other-77");
  });

  /**
   * Observa una portada cuyo script decide el identificador enviado a un proveedor catalogado. El script corre en cada
   * carga: la recarga repite lo que la página conserva en `window.name` y el contexto limpio empieza sin nada.
   */
  async function observeRepeatable(pageScript: string) {
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/g/collect")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>${pageScript} document.write('<img alt="" src="http://${ANALYTICS_HOST}/g/collect?cid=' + id + '">');</script></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = startAnalyticsTunnelProxy(fixturePort, proxiedHostnames);
    const proxyPort = await listen(proxy);
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: launchTrustingFixtureCertificate,
      timeoutMs: 30_000,
      cookieless: {
        catalog: createDefaultPublicAuditTrackerCatalogV2(),
        writeDiagnostic: (diagnostic: PublicAuditV2CookielessDiagnostic) => diagnostics.push(diagnostic),
      },
    });
    return { result, diagnostics };
  }

  const REPEATED_SCRIPT = `var id = window.name.length >= 8 ? window.name : (window.name = "ds-rep-" + Math.random().toString(36).slice(2));`;

  it("measures a stored Hotjar identifier as provider-less: its purpose is undetermined, so it is not a non-exempt identifier", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeCookieless({
      storedValue: VISITOR_VALUE,
      sentValue: VISITOR_VALUE,
      cookieless: true,
      analytics: { host: "static.hotjar.com", path: "/c/hotjar.gif", param: "uid" },
    });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(result.thirdPartyRequests).toEqual([
      expect.objectContaining({ hostname: "static.hotjar.com", outcome: "completed", hasIdentifierParam: true }),
    ]);
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.every((diagnostic) => diagnostic.stage === "request_fingerprint" && diagnostic.causeCode === "purpose_undetermined")).toBe(true);
    expect(JSON.stringify({ result, diagnostics })).not.toContain(VISITOR_VALUE);
  });

  it("publishes a repeated proof for an identifier the client keeps across reloads and that a clean context does not have", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeRepeatable(REPEATED_SCRIPT);

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "repeated" }] });
    // Las cargas auxiliares no cambian la observación: solo consta la primera carga.
    expect(result.thirdPartyRequests).toEqual([
      { hostname: ANALYTICS_HOST, resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ]);
    expect(diagnostics).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("uid");
  });

  it("publishes no provider when the identifier changes on every load", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeRepeatable(`var id = "ds-dist-" + Math.random().toString(36).slice(2);`);

    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(diagnostics).toEqual([]);
  });

  it("publishes no provider when a fixed site parameter also appears in the clean context, without leaking it", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeRepeatable(`var id = "ds-site-fixed-0001";`);

    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [] });
    expect(diagnostics).toEqual([]);
    expect(JSON.stringify({ result, diagnostics })).not.toContain("ds-site-fixed-0001");
  });

  it("publishes both proofs when the identifier is stored in localStorage and also repeats without being stored", { timeout: 60_000 }, async () => {
    const { result, diagnostics } = await observeRepeatable(
      `var id = window.name.length >= 8 ? window.name : (window.name = "ds-both-" + Math.random().toString(36).slice(2)); localStorage.setItem("ds_visitor", id);`,
    );

    expect(result.cookielessIdentifier).toEqual({ status: "measured", completedProofs: ["stored", "repeated"], providers: [{ providerId: "google-analytics", proof: "both" }] });
    expect(diagnostics).toEqual([]);
    expect(JSON.stringify(result)).not.toContain("ds-both-");
  });

  it("degrades only the reload proof when its own request budget overflows in real Chromium, and keeps the main load", { timeout: 90_000 }, async () => {
    // La primera carga hace pocas peticiones; la recarga dispara más peticiones que el cupo auxiliar admite. Sin HSTS:
    // los hosts son loopback del fixture, no proveedores del catálogo.
    const beaconCount = COOKIELESS_AUX_MAX_REQUESTS + 20;
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif") || request.url?.startsWith("/pixel.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>
if (performance.getEntriesByType("navigation")[0].type === "reload") {
  for (let index = 0; index < ${beaconCount}; index += 1) new Image().src = "/beacon.gif?i=" + index;
}
</script>
<img alt="" src="http://${TRACKER_HOST}/pixel.gif?id=1"></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (launchOptions) => chromium.launch(launchOptions),
      timeoutMs: 80_000,
      cookieless: {
        catalog: createDefaultPublicAuditTrackerCatalogV2(),
        writeDiagnostic: (diagnostic: PublicAuditV2CookielessDiagnostic) => diagnostics.push(diagnostic),
      },
    });

    expect(result).toMatchObject({ status: "observed", cookielessIdentifier: { status: "not_measured_budget", completedProofs: [], providers: [] } });
    expect(result.thirdPartyRequests).toEqual([expect.objectContaining({ hostname: TRACKER_HOST, statusCode: 200, outcome: "completed" })]);
    expect(result.discardedEntries).toBe(0);
    expect(diagnostics).toEqual([{ type: "public_audit_v2_cookieless_identifier", stage: "repeat_reload", causeCode: "budget_exceeded" }]);
    expect(proxiedHostnames).toEqual(expect.arrayContaining([FIXTURE_HOST, TRACKER_HOST]));
  });

  it("keeps each auxiliary stage on its own cap: 300 requests in the reload and 300 in the clean context both complete in real Chromium", { timeout: 120_000 }, async () => {
    // Cada carga hace 300 peticiones. Ambas juntas (600) superan el cupo de 500 de una etapa: con un cupo compartido, la
    // recarga consumía el cupo y el contexto limpio se cortaba. Con un cupo por etapa las dos pruebas se completan.
    const beaconCount = 300;
    const fixture = createServer((request, response) => {
      if (request.url?.startsWith("/beacon.gif") || request.url?.startsWith("/pixel.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>
for (let index = 0; index < ${beaconCount}; index += 1) new Image().src = "/beacon.gif?i=" + index;
</script>
<img alt="" src="http://${TRACKER_HOST}/pixel.gif?id=1"></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    const fixturePort = await listen(fixture);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const diagnostics: PublicAuditV2CookielessDiagnostic[] = [];

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}/`,
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher: (launchOptions) => chromium.launch(launchOptions),
      timeoutMs: 100_000,
      cookieless: {
        catalog: createDefaultPublicAuditTrackerCatalogV2(),
        writeDiagnostic: (diagnostic: PublicAuditV2CookielessDiagnostic) => diagnostics.push(diagnostic),
      },
    });

    expect(result).toMatchObject({
      status: "observed",
      cookielessIdentifier: { status: "measured", completedProofs: ["stored", "repeated"], providers: [] },
    });
    expect(diagnostics).toEqual([]);
    expect(proxiedHostnames).toEqual(expect.arrayContaining([FIXTURE_HOST, TRACKER_HOST]));
  });

  it("omits cookielessIdentifier entirely when the option is absent", { timeout: 60_000 }, async () => {
    const { result } = await observeCookieless({ storedValue: VISITOR_VALUE, sentValue: VISITOR_VALUE, cookieless: false });

    expect(result).toMatchObject({ status: "observed", pageLoad: "complete" });
    expect(result).not.toHaveProperty("cookielessIdentifier");
  });

  // mac/tercero: la marca y los hosts salen de Chromium real por el ejecutor y el coordinador hasta el cliente del worker.
  it.each([
    ["el gestor de consentimiento cuelga", "cmp.consent-manager.example.net", "hang_always"],
    ["un servicio de publicidad cuelga", "ads.network.example.org", "hang_always"],
    ["el tercero responde al segundo intento", "ads.network.example.org", "hang_first_only"],
  ] as const)("tercero colgado de extremo a extremo con Chromium real: %s", { timeout: 90_000 }, async (_name, host, behaviour) => {
    let scriptRequests = 0;
    const fixture = createServer((request, response) => {
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><title>Fixture</title><main><h1>Portada</h1></main><script src="http://${host}/tag.js" async></script>`);
        return;
      }
      scriptRequests += 1;
      if (behaviour === "hang_first_only" && scriptRequests > 1) {
        response.writeHead(200, { "content-type": "application/javascript" });
        response.end("");
      }
      // En el resto de peticiones el servicio no responde nunca.
    });
    servers.push(fixture);
    trackConnections(fixture, openSockets);
    const fixturePort = await listen(fixture);
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, []));
    proxy.on("connect", (_request, socket) => socket.destroy());
    servers.push(proxy);
    trackConnections(proxy, openSockets);
    const proxyPort = await listen(proxy);
    const proxyUrl = `http://127.0.0.1:${proxyPort}`;

    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: (requestText: string) => answerPublicAuditV2BrowserRequest(requestText, async (input) => {
        let line = "";
        await runPublicAuditV2BrowserExecutor({
          readInput: async () => serializePublicAuditV2BrowserRunInput(input),
          writeLine: (written) => { line = written; },
          proxyUrl,
          sleep: async () => undefined,
          createAfterObserve: () => async () => { throw new Error("unused"); },
          observe: (options) => observePublicAuditV2BeforeChoice({
            ...options,
            // El fixture sirve http por el proxy de prueba; la entrada del contrato exige https.
            targetUrl: `http://${FIXTURE_HOST}/`,
            launcher: (launchOptions) => chromium.launch(launchOptions),
            timeoutMs: 6_000, quietWindowMs: 300, quietMaxWaitMs: 2_000, hungThirdPartyAfterMs: 1_500,
          }),
          measurePerformance: async () => [],
        });
        const answer = JSON.parse(line) as { observation?: PublicAuditV2BrowserObservation; failure?: { codes: never[] } };
        if (answer.observation === undefined) throw new PublicAuditV2BrowserRunFailedError(answer.failure!.codes);
        return answer.observation;
      }, new AbortController().signal),
    });

    const observation = await client.observe("https://scan-fixture.example.net/", new AbortController().signal, {});

    expect(observation.status).toBe("observed");
    if (behaviour === "hang_always") {
      expect(observation.pageLoad).toBe("incomplete");
      expect(observation.loadHungThirdParty).toEqual([host]);
      // Un único reintento: la primera observación y la segunda.
      expect(scriptRequests).toBe(2);
    } else {
      expect(observation.pageLoad).toBe("complete");
      expect(observation).not.toHaveProperty("loadHungThirdParty");
      expect(scriptRequests).toBe(2);
    }
  });
});

/** Proxy de prueba que recuerda sus conexiones para poder cerrarlas aunque nunca respondan. */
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
  // Absoluta en el proxy HTTP; relativa dentro de un túnel TLS, donde el host viene en la cabecera Host.
  const target = new URL(request.url ?? "", `https://${request.headers.host ?? FIXTURE_HOST}`);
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

function portOf(server: NetServer): number {
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
  return (address as AddressInfo).port;
}

function listen(server: NetServer): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(portOf(server)));
  });
}

function closeServer(server: NetServer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
