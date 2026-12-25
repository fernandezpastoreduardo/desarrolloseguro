import { createRequire } from "node:module";
import { createServer, type Server as HttpsServer } from "node:https";
import { connect as tcpConnect, type AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { createPrivacyEgressProxy } from "./privacy-egress-proxy.js";
import { observePublicAuditV2BeforeChoice } from "./public-audit-v2-browser-observation.js";
import { analyzePublicAuditV2ConsentControls } from "./public-audit-v2-consent-control-detector.js";
import { repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";

/*
 * Recorrido de producción del observador con redirección del mismo sitio (apex 301 -> www) y un banner de CMP cuyos
 * botones no tienen identificador DOM (marcado al estilo CookieYes, escrito para esta prueba). Chromium real, proxy de
 * egreso real (`createPrivacyEgressProxy`) con DNS y conexión inyectados hacia un servidor TLS loopback: sin red externa.
 */
const APEX = "example.com";
const WWW = "www.example.com";
const PUBLIC_ADDRESS = "93.184.216.34";
const PRIVATE_HOST = "internal.example.com";

const BANNER = `<div class="cky-consent-container cky-box-bottom-left" tabindex="0">
  <div class="cky-consent-bar" data-cky-tag="notice">
    <div class="cky-notice">
      <p class="cky-title">Valoramos tu privacidad</p>
      <div class="cky-notice-des"><p>Usamos cookies propias y de terceros.</p></div>
      <div class="cky-notice-btn-wrapper">
        <button class="cky-btn cky-btn-customize" data-cky-tag="settings-button">Personalizar</button>
        <button class="cky-btn cky-btn-reject" data-cky-tag="reject-button">Rechazar todo</button>
        <button class="cky-btn cky-btn-accept" data-cky-tag="accept-button">Aceptar todo</button>
      </div>
    </div>
  </div>
</div>`;

const PAGE = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head>
<body><main><h1>Portada de prueba</h1></main>${BANNER}
<script>document.cookie = "cookieyes-consent=fixture; path=/";</script></body></html>`;

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: (hostname?: string) => { certificate: string; privateKey: string } };

describe("public audit V2 observation after an apex to www redirect, Chromium real", () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const close of closers.splice(0)) await close();
  });

  async function observe(apexLocation: string, onNetworkFailure: (cause: "network_changed") => void) {
    const requests: string[] = [];
    const tls = createEphemeralHttpsFixture(WWW);
    const fixture: HttpsServer = createServer({ key: tls.privateKey, cert: tls.certificate }, (request, response) => {
      requests.push(`${request.headers.host}${request.url}`);
      if (request.headers.host === APEX) {
        response.writeHead(301, { location: apexLocation, "content-length": "0" }).end();
        return;
      }
      if (request.url === "/") {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8", "set-cookie": "PHPSESSID=fixture; Path=/; Secure; HttpOnly" });
        response.end(PAGE);
        return;
      }
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => fixture.listen(0, "127.0.0.1", () => resolve()));
    closers.push(async () => {
      fixture.closeAllConnections();
      await new Promise<void>((resolve) => fixture.close(() => resolve()));
    });
    const fixturePort = (fixture.address() as AddressInfo).port;
    const resolved: string[] = [];
    const proxy = createPrivacyEgressProxy({
      host: "127.0.0.1",
      maxReceivedBytes: 4 * 1024 * 1024,
      lookup: async (hostname) => {
        resolved.push(hostname);
        return [{ address: hostname === PRIVATE_HOST ? "10.0.0.7" : PUBLIC_ADDRESS, family: 4 }];
      },
      connectPinned: () => tcpConnect({ host: "127.0.0.1", port: fixturePort }),
    });
    const address = await proxy.listen();
    closers.push(() => proxy.close());

    const observation = await observePublicAuditV2BeforeChoice({
      targetUrl: `https://${APEX}/`,
      proxyUrl: `http://127.0.0.1:${address.port}`,
      signal: new AbortController().signal,
      launcher: (options) => chromium.launch({ ...options, args: [...options.args, "--ignore-certificate-errors"] }),
      timeoutMs: 40_000,
      consentStage: true,
      onDiagnostic: ({ causeCode }) => {
        if (causeCode === "navigation_network_changed" || causeCode === "navigation_document_network_changed") {
          onNetworkFailure("network_changed");
        }
      },
    });
    return { observation, requests, resolved };
  }

  it("follows the redirect and gives consent context to banner buttons without a DOM id", { timeout: 60_000 }, async () => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      const { observation, requests, resolved } = await observe(`https://${WWW}/`, onNetworkFailure);

      expect(observation).toMatchObject({ status: "observed", pageLoad: "complete" });
      expect(requests.slice(0, 2)).toEqual([`${APEX}/`, `${WWW}/`]);
      expect(resolved).toEqual(expect.arrayContaining([APEX, WWW]));
      expect(observation.cookies.map(({ name, domain }) => `${name}@${domain}`).sort()).toEqual(
        [`PHPSESSID@${WWW}`, `cookieyes-consent@${WWW}`],
      );
      const capture = observation.consentStageCapture;
      if (capture === undefined || !("controlNodes" in capture)) throw new Error("the fixture must be captured");
      expect(capture.controlNodes.map(({ text, domId, consentContainer }) => ({ text, domId, consentContainer }))).toEqual([
        { text: "Personalizar", domId: null, consentContainer: true },
        { text: "Rechazar todo", domId: null, consentContainer: true },
        { text: "Aceptar todo", domId: null, consentContainer: true },
      ]);
      expect(analyzePublicAuditV2ConsentControls(capture.controlNodes)).toEqual({
        classes: ["configure", "reject", "accept"],
        contextlessConsentControls: 0,
      });
    });
  });

  it("blocks a redirect hop that resolves to a private address at the egress proxy", { timeout: 60_000 }, async () => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      const { observation, requests, resolved } = await observe(`https://${PRIVATE_HOST}/`, onNetworkFailure);

      expect(observation.status).toBe("failed");
      expect(resolved).toContain(PRIVATE_HOST);
      expect(requests).toEqual([`${APEX}/`]);
    });
  });
});
