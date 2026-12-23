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

const SDK_LOADER = `
window.didomiConfig = { version: 1 };
window.didomiOnReady = window.didomiOnReady || [];
window.Didomi = { version: "fixture" };
document.cookie = "__COOKIE__=fixture-value; path=/";
window.didomiOnReady.splice(0).forEach((callback) => callback(window.Didomi));
`;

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

  async function observeFixture(siteHandler: (base: string) => (request: IncomingMessage, response: ServerResponse) => void) {
    let base = "";
    base = await serve((request, response) => siteHandler(base)(request, response));
    const browser = await chromium.launch({ headless: true });
    browsers.push(browser);
    const context = await browser.newContext({ serviceWorkers: "block" });
    const fixturePage = await context.newPage();
    const responses = attachDidomiResponseRecorder(fixturePage, "127.0.0.1");
    await fixturePage.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    return captureDidomiProcedure({ context, page: fixturePage, responses });
  }

  function html(body: string) {
    return (_request: IncomingMessage, response: ServerResponse) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(body);
    };
  }

  function sdkSite(cookieName: string) {
    return (base: string) => (request: IncomingMessage, response: ServerResponse) => {
      if (request.url === "/didomi/loader.js") {
        response.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
        response.end(SDK_LOADER.replace("__COOKIE__", cookieName));
        return;
      }
      html(page(`${base}/didomi/loader.js`, null))(request, response);
    };
  }

  it("detecta Didomi en dominio propio con cookie creada tras init y conserva la evidencia", { timeout: 60_000 }, async () => {
    const observation = await observeFixture(sdkSite("didomi_token"));

    expect(observation.captureStatus).toBe("complete");
    expect(observation.detection?.status).toBe("detected");
    expect(observation.detection?.distinctSignalKinds).toEqual(
      expect.arrayContaining(["sdk_global", "sdk_event", "config_object", "cookie_created_after_init"]),
    );
    expect(observation.sdkOrigin).toBe("first_party_custom_domain");
    expect(observation.cookiesCreatedAfterInit).toEqual(["didomi_token"]);
    expect(observation.sdkRequests.length).toBeGreaterThanOrEqual(1);
    const first = observation.sdkRequests[0];
    expect(first).toMatchObject({ ok: true, record: { responseStatus: 200, configPresent: true } });
    if (first?.ok) {
      expect(first.record.url).toContain("/didomi/loader.js");
      expect(first.record.initiator).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/u);
      expect(new Date(first.record.capturedAt).toISOString()).toBe(first.record.capturedAt);
    }
    expect(observation.didomiDcs).toBeNull();
  });

  it("una página sin Didomi no detecta nada y no inventa evidencia", { timeout: 60_000 }, async () => {
    const observation = await observeFixture(() => html(page(null, null)));

    expect(observation.captureStatus).toBe("complete");
    expect(observation.detection?.status).toBe("not_detected");
    expect(observation.sdkOrigin).toBeNull();
    expect(observation.sdkRequests).toEqual([]);
    expect(observation.cookiesCreatedAfterInit).toEqual([]);
  });

  it("una cookie de nombre cercano tras init no cuenta como señal de cookie", { timeout: 60_000 }, async () => {
    const observation = await observeFixture(sdkSite("didomi_token2"));

    expect(observation.cookiesCreatedAfterInit).toEqual([]);
    expect(observation.detection?.distinctSignalKinds).not.toContain("cookie_created_after_init");
    expect(observation.detection?.distinctSignalKinds).toEqual(expect.arrayContaining(["sdk_global", "config_object"]));
  });
});
