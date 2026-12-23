import { existsSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { captureNoticeSnapshot } from "./public-audit-v2-notice-snapshot-capture.js";
import { detectPublicAuditV2Notice } from "./public-audit-v2-notice-detector.js";
import { consentStageCaptureIssues } from "./public-audit-v2-consent-stage-transport.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";
import { NOTICE_SNAPSHOT_SETTLE_MS } from "./public-audit-v2-notice-snapshot-limits.js";

/*
 * Chromium real contra fixtures servidos en loopback. Cada caso sirve su página y, cuando hace falta, un frame de otro
 * origen (otro puerto de loopback). El texto y la URL de la página se comprueban como ausentes de la salida.
 */

const chromiumAvailable = existsSync(chromium.executablePath());
const PAGE_SECRET_TEXT = "ds-secret-page-text-4471";
const SAME_ORIGIN_FRAME_PATH = "/frame-same-origin-7c2e.html";

type Route = { status?: number; body: string };

describe.skipIf(!chromiumAvailable)("public audit V2 notice snapshot capture (Chromium real)", () => {
  const servers: Server[] = [];
  const openSockets: Socket[] = [];
  const browsers: Browser[] = [];

  afterEach(async () => {
    for (const socket of openSockets.splice(0)) socket.destroy();
    for (const server of servers.splice(0)) await closeServer(server);
    for (const browser of browsers.splice(0)) await browser.close().catch(() => undefined);
  });

  async function serve(routes: Record<string, Route>): Promise<string> {
    const server = createServer((request, response) => {
      const route = routes[request.url ?? ""];
      if (route === undefined) {
        response.writeHead(404);
        response.end();
        return;
      }
      response.writeHead(route.status ?? 200, { "content-type": "text/html; charset=utf-8" });
      response.end(route.body);
    });
    trackConnections(server, openSockets);
    servers.push(server);
    const port = await listen(server);
    return `http://127.0.0.1:${port}`;
  }

  async function openPage(): Promise<{ page: Page; browser: Browser }> {
    const browser = await chromium.launch({ headless: true });
    browsers.push(browser);
    const page = await browser.newPage();
    return { page, browser };
  }

  async function captureOn(url: string, limits?: Parameters<typeof captureNoticeSnapshot>[0]["limits"]): Promise<PublicAuditV2NoticeSnapshot> {
    const { page } = await openPage();
    await page.goto(url, { waitUntil: "load" });
    const { snapshot } = await captureNoticeSnapshot({
      page,
      signal: new AbortController().signal,
      loadReached: true,
      limits: { settleMs: 0, ...limits },
    });
    return snapshot;
  }

  it("captures control labels with line breaks as a snapshot the consent stage transport accepts", { timeout: 60_000 }, async () => {
    // Los textos de los controles reales llevan saltos de línea y sangrías del HTML: el validador de la etapa no los admite.
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div id="cookie-banner" class="cookie-notice" role="dialog"><p>${PAGE_SECRET_TEXT}</p>
  <button>
    Rechazar
    todo
  </button>
  <a href="/politica" aria-label="Configurar\ttodo">Configurar</a></div>
<main><p>Portada</p></main></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);
    const labels = JSON.stringify(snapshot).match(/"labelText":"[^"]*"/gu) ?? [];

    expect(labels.length).toBeGreaterThan(0);
    expect(labels.some((label) => /\\[nt]/u.test(label))).toBe(false);
    expect(consentStageCaptureIssues({ snapshot, controlNodes: [] })).toEqual([]);
  });

  it("detects a banner with accept and reject controls in the main document, without leaking page text or URLs", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div id="cookie-banner" class="cookie-notice" role="dialog"><p>${PAGE_SECRET_TEXT}</p><button>Rechazar todo</button><button>Aceptar</button></div>
<main><p>Portada</p></main></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.truncation).toBeNull();
    expect(snapshot.scopes.map((scope) => scope.kind)).toEqual(["document"]);
    const detection = detectPublicAuditV2Notice(snapshot);
    expect(detection.state).toBe("notice_present_not_recognized");
    expect(detection.reasons).toEqual(expect.arrayContaining(["generic_notice_signal", "reject_control_present", "accept_control_present"]));
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain(PAGE_SECRET_TEXT);
    expect(serialized).not.toContain(origin);
  });

  it("reports a banner with only an accept control as present, not as absence", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<section class="consent-box"><button>Aceptar</button></section><main><p>Portada</p></main></body></html>`,
      },
    });
    const detection = detectPublicAuditV2Notice(await captureOn(`${origin}/`));

    expect(detection.state).toBe("notice_present_not_recognized");
    expect(detection.reasons).toEqual(expect.arrayContaining(["accept_control_present", "generic_notice_signal"]));
    expect(detection.reasons).not.toContain("reject_control_present");
  });

  it("delivers labels with line breaks and indentation normalized, so the consent stage validator accepts them", { timeout: 60_000 }, async () => {
    // Formato real de los sitios: la etiqueta llega con saltos de línea y sangrías del marcado.
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div id="cookie-banner" class="cookie-notice" role="dialog"><p>Privacidad</p>
  <button>
              
  Para personas
   </button>
  <button>
    Rechazar   todo
  </button>
  <button>
     
  </button>
  <button>${" ".repeat(80)}Aceptar</button>
</div><main><p>Portada</p></main></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(consentStageCaptureIssues({ snapshot, controlNodes: [] })).toEqual([]);
    const buttons = snapshot.scopes.flatMap((scope) => (scope.kind === "document" ? scope.nodes : []))
      .flatMap((node) => node.children ?? [])
      .filter((node) => node.tag === "button");
    expect(buttons.map((node) => node.labelText)).toEqual(["Para personas", "Rechazar todo", undefined, "Aceptar"]);
  });

  it("marks a cross-origin iframe as frame_inaccessible and keeps the document scope", { timeout: 60_000 }, async () => {
    const otherOrigin = await serve({
      "/": { body: `<!doctype html><html><body><div role="dialog"><button>Rechazar todo</button></div></body></html>` },
    });
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<main><p>Portada</p></main><iframe src="${otherOrigin}/"></iframe></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.scopes).toEqual([
      expect.objectContaining({ kind: "document" }),
      { kind: "frame_inaccessible" },
    ]);
    const detection = detectPublicAuditV2Notice(snapshot);
    expect(detection.state).toBe("not_evaluable_truncated");
    expect(detection.reasons).toContain("frame_inaccessible");
    expect(detection.counts.inaccessibleFrames).toBe(1);
  });

  it("inspects a same-origin iframe and reports a banner inside it as present", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<main><p>Portada</p></main><iframe src="${SAME_ORIGIN_FRAME_PATH}"></iframe></body></html>`,
      },
      [SAME_ORIGIN_FRAME_PATH]: {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body>
<div class="cmp-consent"><button>Configurar</button></div></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.scopes.map((scope) => scope.kind)).toEqual(["document", "frame"]);
    const detection = detectPublicAuditV2Notice(snapshot);
    expect(detection.state).toBe("notice_present_not_recognized");
    expect(detection.reasons).toEqual(expect.arrayContaining(["settings_control_present"]));
  });

  it("walks open shadow DOM and reports a reject control inside it", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div id="host"></div><main><p>Portada</p></main>
<script>
const root = document.getElementById("host").attachShadow({ mode: "open" });
root.innerHTML = '<div role="dialog"><button>Rechazar</button></div>';
</script></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    const detection = detectPublicAuditV2Notice(snapshot);
    expect(detection.state).toBe("notice_present_not_recognized");
    expect(detection.reasons).toEqual(expect.arrayContaining(["reject_control_present"]));
  });

  it("does not inspect closed shadow DOM, which stays outside the snapshot (documented limitation)", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div id="host"></div><main><p>Portada</p></main>
<script>
const root = document.getElementById("host").attachShadow({ mode: "closed" });
root.innerHTML = '<div role="dialog"><button>Rechazar</button></div>';
</script></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(JSON.stringify(snapshot)).not.toContain("Rechazar");
    expect(detectPublicAuditV2Notice(snapshot).state).toBe("absent_untruncated");
  });

  it("reports a page without any notice as absent and untruncated", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<main><h1>Portada</h1><p>${PAGE_SECRET_TEXT}</p><a href="/otra">Otra sección</a></main></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.truncation).toBeNull();
    expect(snapshot.tcfApiPresent).toBe(false);
    expect(detectPublicAuditV2Notice(snapshot).state).toBe("absent_untruncated");
    expect(JSON.stringify(snapshot)).not.toContain(PAGE_SECRET_TEXT);
  });

  it("reports the presence of the TCF API function on the main document without reading its value", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<main><p>Portada</p></main><script>window.__tcfapi = function () {};</script></body></html>`,
      },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.tcfApiPresent).toBe(true);
    expect(detectPublicAuditV2Notice(snapshot).reasons).toContain("tcf_api_present");
  });

  it("truncates a huge page by tree budget and never reports absence", { timeout: 90_000 }, async () => {
    const links = Array.from({ length: 2_500 }, (_, index) => `<a href="/p${index}">Enlace ${index}</a>`).join("");
    const origin = await serve({
      "/": { body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main>${links}</main></body></html>` },
    });
    const snapshot = await captureOn(`${origin}/`);

    expect(snapshot.truncation).toBe("tree");
    const detection = detectPublicAuditV2Notice(snapshot);
    expect(detection.state).toBe("not_evaluable_truncated");
    expect(detection.reasons).toContain("tree_truncated");
  });

  it("truncates by DOM budget when the explicit limit is exceeded", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": { body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><p>a</p><p>b</p><p>c</p></main></body></html>` },
    });
    const snapshot = await captureOn(`${origin}/`, { domElements: 3 });

    expect(snapshot.truncation).toBe("dom");
    expect(detectPublicAuditV2Notice(snapshot).reasons).toContain("dom_truncated");
  });

  it("truncates by scope budget when the page has more frames than allowed", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<iframe src="${SAME_ORIGIN_FRAME_PATH}"></iframe></body></html>`,
      },
      [SAME_ORIGIN_FRAME_PATH]: { body: `<!doctype html><html><body><p>frame</p></body></html>` },
    });
    const snapshot = await captureOn(`${origin}/`, { scopes: 1 });

    expect(snapshot.truncation).toBe("budget");
    expect(snapshot.scopes.map((scope) => scope.kind)).toEqual(["document"]);
  });

  it("marks the capture as truncated by time when load was not reached", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": { body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main>Portada</main></body></html>` },
    });
    const { page } = await openPage();
    await page.goto(origin + "/", { waitUntil: "load" });
    const { snapshot } = await captureNoticeSnapshot({
      page,
      signal: new AbortController().signal,
      loadReached: false,
      limits: { settleMs: 0 },
    });

    expect(snapshot.truncation).toBe("time");
    expect(detectPublicAuditV2Notice(snapshot).state).toBe("not_evaluable_truncated");
  });

  it("waits the fixed settle window after load before walking the document", { timeout: 60_000 }, async () => {
    const origin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<main><p>Portada</p></main>
<script>setTimeout(() => { const d = document.createElement("div"); d.setAttribute("role", "dialog"); d.innerHTML = "<button>Rechazar todo</button>"; document.body.appendChild(d); }, 1000);</script>
</body></html>`,
      },
    });
    const { page } = await openPage();
    await page.goto(`${origin}/`, { waitUntil: "load" });
    const startedAt = Date.now();
    const { snapshot } = await captureNoticeSnapshot({ page, signal: new AbortController().signal, loadReached: true });
    const elapsedMs = Date.now() - startedAt;

    expect(elapsedMs).toBeGreaterThanOrEqual(NOTICE_SNAPSHOT_SETTLE_MS - 50);
    expect(detectPublicAuditV2Notice(snapshot).reasons).toContain("reject_control_present");
  });

  it("is off by default and, when requested, hands the snapshot to the observation through the real browser and proxy", { timeout: 120_000 }, async () => {
    const fixtureOrigin = await serve({
      "/": {
        body: `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body>
<div class="cookie-notice" role="dialog"><button>Aceptar</button></div><main><p>Portada</p></main></body></html>`,
      },
    });
    const fixturePort = Number(new URL(fixtureOrigin).port);
    const proxiedHostnames: string[] = [];
    const proxy = createServer((request, response) => forwardThroughProxy(request, response, fixturePort, proxiedHostnames));
    proxy.on("connect", (_request, socket) => socket.destroy());
    trackConnections(proxy, openSockets);
    servers.push(proxy);
    const proxyPort = await listen(proxy);
    const launcher: BrowserLauncher = (options) => chromium.launch(options);
    const common = {
      targetUrl: "http://scan-fixture.example.net/",
      proxyUrl: `http://127.0.0.1:${proxyPort}`,
      signal: new AbortController().signal,
      launcher,
      timeoutMs: 60_000,
    };

    const received: PublicAuditV2NoticeSnapshot[] = [];
    const withHook = await observePublicAuditV2BeforeChoice({
      ...common,
      noticeSnapshot: { onSnapshot: (snapshot) => received.push(snapshot) },
    });
    expect(withHook.status).toBe("observed");
    expect(received).toHaveLength(1);
    expect(detectPublicAuditV2Notice(received[0]!).state).toBe("notice_present_not_recognized");
    expect(JSON.stringify(withHook)).not.toContain("Aceptar");

    const withoutHook = await observePublicAuditV2BeforeChoice({ ...common, timeoutMs: 30_000 });
    expect(withoutHook.status).toBe("observed");
    expect(received).toHaveLength(1);
    expect(proxiedHostnames).toEqual(expect.arrayContaining(["scan-fixture.example.net"]));
  });
});

function trackConnections(server: Server, sockets: Socket[]): void {
  server.on("connection", (socket) => {
    sockets.push(socket);
    socket.on("close", () => {
      const index = sockets.indexOf(socket);
      if (index >= 0) sockets.splice(index, 1);
    });
  });
}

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

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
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
