import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { attachDidomiResponseRecorder, captureDidomiProcedure } from "./privacy-didomi-browser-capture.js";

/*
 * Recorrido con Chromium real en loopback y fixtures locales (nunca sitios externos).
 * El SDK de Didomi se simula en el propio host (dominio propio) y se carga de forma asíncrona, como en la web real,
 * para que la cookie se cree después de la lectura base.
 */
// Playwright usa chromium_headless_shell en headless: se comprueba lanzando, no mirando la ruta del ejecutable.
async function canLaunchHeadlessChromium(): Promise<boolean> {
  try {
    const browser = await chromium.launch({ headless: true });
    await browser.close();
    return true;
  } catch {
    return false;
  }
}

const chromiumAvailable = await canLaunchHeadlessChromium();

// El loader responde enseguida, pero el SDK se inicializa 1 s después: la lectura base (tras la respuesta) ve el SDK sin iniciar.
const SDK_LOADER = `
setTimeout(function () {
  window.didomiConfig = { version: 1 };
  window.didomiOnReady = window.didomiOnReady || [];
  window.Didomi = { version: "fixture" };
  document.cookie = "__COOKIE__=fixture-value; path=/";
  window.didomiOnReady.splice(0).forEach((callback) => callback(window.Didomi));
}, 1000);
`;

// La URL del loader lleva query y fragmento a propósito: la evidencia no debe conservarlos.
const SDK_SRC_WITH_IDENTIFIERS = "/didomi/loader.js?uid=secreto-usuario-7&utm=campana#fragmento-privado";

function page(scriptSrc: string | null, cookieName: string | null): string {
  const loader = scriptSrc === null
    ? ""
    : `<script>setTimeout(function () { var s = document.createElement("script"); s.src = "${scriptSrc}"; document.head.appendChild(s); }, 300);</script>`;
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada</h1></main>${loader}${cookieName ? `<script>document.cookie="${cookieName}=x; path=/";</script>` : ""}</body></html>`;
}

describe.skipIf(!chromiumAvailable)("procedimiento Didomi en navegador (Chromium real, loopback)", () => {
  const servers: Server[] = [];
  const browsers: Browser[] = [];

  afterEach(async () => {
    for (const browser of browsers.splice(0)) await browser.close().catch(() => undefined);
    for (const server of servers.splice(0)) await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  async function serve(handler: (request: IncomingMessage, response: ServerResponse) => void): Promise<string> {
    const server = createServer(handler);
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  // awaitSdk: espera a la respuesta del SDK antes de capturar (en el observador lo hace la fase previa de navegación).
  async function observeFixture(
    siteHandler: (base: string) => (request: IncomingMessage, response: ServerResponse) => void,
    options: { awaitSdk: boolean; path?: string } = { awaitSdk: false },
  ) {
    let base = "";
    base = await serve((request, response) => siteHandler(base)(request, response));
    const browser = await chromium.launch({ headless: true });
    browsers.push(browser);
    const context = await browser.newContext({ serviceWorkers: "block" });
    const fixturePage = await context.newPage();
    const responses = attachDidomiResponseRecorder(fixturePage, "127.0.0.1");
    const sdkLoaded = options.awaitSdk
      ? fixturePage.waitForResponse((response) => new URL(response.url()).pathname === "/didomi/loader.js")
      : null;
    await fixturePage.goto(`${base}${options.path ?? "/"}`, { waitUntil: "domcontentloaded" });
    if (sdkLoaded) await sdkLoaded;
    const observation = await captureDidomiProcedure({ context, page: fixturePage, responses });
    return { observation, base };
  }

  function html(body: string) {
    return (_request: IncomingMessage, response: ServerResponse) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(body);
    };
  }

  function sdkSite(cookieName: string) {
    return (base: string) => (request: IncomingMessage, response: ServerResponse) => {
      if (new URL(request.url ?? "/", base).pathname === "/didomi/loader.js") {
        response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
        response.end(SDK_LOADER.replace("__COOKIE__", cookieName));
        return;
      }
      html(page(`${base}${SDK_SRC_WITH_IDENTIFIERS}`, null))(request, response);
    };
  }

  it("detecta Didomi en dominio propio con cookie creada tras init y conserva la evidencia", { timeout: 60_000 }, async () => {
    const { observation, base } = await observeFixture(sdkSite("didomi_token"), { awaitSdk: true });

    expect(observation).not.toBeNull();
    expect(observation?.captureStatus).toBe("complete");
    expect(observation?.detection?.status).toBe("detected");
    expect(observation?.detection?.distinctSignalKinds).toEqual(
      expect.arrayContaining(["sdk_global", "sdk_event", "config_object", "cookie_created_after_init"]),
    );
    expect(observation?.sdkOrigin).toBe("first_party_custom_domain");
    expect(observation?.cookiesCreatedAfterInit).toEqual(["didomi_token"]);
    expect(observation?.sdkRequests.length).toBeGreaterThanOrEqual(1);
    const first = observation?.sdkRequests[0];
    expect(first).toMatchObject({ ok: true, record: { responseStatus: 200, configPresent: true } });
    if (first?.ok) {
      // Solo origen + ruta: ni la query del loader ni el fragmento aparecen en el registro.
      expect(first.record.url).toBe(`${base}/didomi/loader.js`);
      expect(first.record.url).not.toMatch(/[?#]|secreto-usuario|campana|fragmento-privado/u);
      expect(first.record.initiator).toBe(`${base}/`);
      expect(new Date(first.record.capturedAt).toISOString()).toBe(first.record.capturedAt);
    }
    // La cookie del fixture es didomi_token, no didomi_dcs: no hay clasificación de didomi_dcs.
    expect(observation?.didomiDcs).toBeNull();
  });

  it("sin query ni fragmento en la página, el iniciador conserva solo origen y ruta", { timeout: 60_000 }, async () => {
    const { observation, base } = await observeFixture(sdkSite("didomi_token"), {
      awaitSdk: true,
      path: "/?email=persona%40ejemplo.es#seccion",
    });

    const first = observation?.sdkRequests[0];
    expect(first?.ok).toBe(true);
    if (first?.ok) {
      expect(first.record.initiator).toBe(`${base}/`);
      expect(first.record.initiator).not.toMatch(/[?#]|persona/u);
    }
  });

  it("una página sin Didomi no detecta nada: la captura devuelve null y no espera al SDK", { timeout: 60_000 }, async () => {
    const started = Date.now();
    const { observation } = await observeFixture(() => html(page(null, null)));
    const elapsedMs = Date.now() - started;

    expect(observation).toBeNull();
    // Sin indicio no hay sondeo de 3 s: el tiempo total de la navegación de prueba queda muy por debajo.
    expect(elapsedMs).toBeLessThan(2_500);
  });

  it("una cookie de nombre cercano tras init no cuenta como señal de cookie", { timeout: 60_000 }, async () => {
    const { observation } = await observeFixture(sdkSite("didomi_token2"), { awaitSdk: true });

    expect(observation?.cookiesCreatedAfterInit).toEqual([]);
    expect(observation?.detection?.distinctSignalKinds).not.toContain("cookie_created_after_init");
    expect(observation?.detection?.distinctSignalKinds).toEqual(expect.arrayContaining(["sdk_global", "config_object"]));
  });
});
