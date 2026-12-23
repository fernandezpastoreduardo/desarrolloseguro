/* global AbortSignal */
import process from "node:process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { connect as tcpConnect } from "node:net";
import { createServer as createHttpsServer } from "node:https";
import { createRequire } from "node:module";
import { URL } from "node:url";
import { chromium } from "playwright";
import puppeteer from "puppeteer-core";
import { createPrivacyEgressProxy } from "../dist/privacy-egress-proxy.js";
import { resolveLighthouseHeadlessShellPath } from "../dist/lighthouse-mobile-profile.js";
import { observePrivacyBehavior } from "../dist/privacy-browser-observer.js";

const require = createRequire(import.meta.url);
const { createEphemeralHttpsFixture } = require("../test/fixtures/https-fixture.cjs");

async function main() {
  const lighthouseBrowser = await puppeteer.launch({
    headless: true,
    executablePath: resolveLighthouseHeadlessShellPath(chromium.executablePath()),
    args: ["--no-sandbox", "--disable-breakpad", "--disable-background-networking", "--disable-dev-shm-usage"],
  });
  await lighthouseBrowser.close();

  const hostname = "solistos.example.org";
  const redirectHostname = "landing.example.net";
  const browserRequestFailures = [];
  const certificate = createEphemeralHttpsFixture();
  const httpsServer = createHttpsServer({ key: certificate.privateKey, cert: certificate.certificate }, (request, response) => {
    let requestUrl;
    try { requestUrl = new URL(request.url ?? "/", `https://${request.headers.host ?? "unknown"}`); }
    catch { response.writeHead(400).end(); return; }
    const requestHostname = requestUrl.hostname;
    if (requestHostname === hostname && requestUrl.pathname === "/") {
      response.writeHead(302, { location: `https://${redirectHostname}/landing?token=synthetic-secret`, "cache-control": "no-store" }).end();
      return;
    }
    if (requestHostname === redirectHostname && requestUrl.pathname === "/landing") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(FIXTURE_HTML);
      return;
    }
    if (requestHostname === "www.google-analytics.com" && requestUrl.pathname === "/g/collect") {
      response.writeHead(204).end();
      return;
    }
    response.writeHead(404, { "content-length": "0" }).end();
  });
  httpsServer.listen(0, "127.0.0.1");
  await once(httpsServer, "listening");
  const fixturePort = httpsServer.address().port;
  const egressProxy = createPrivacyEgressProxy({
    host: "127.0.0.1",
    maxReceivedBytes: 2_000_000,
    lookup: async () => [{ address: "8.8.8.8", family: 4 }],
    connectPinned: () => tcpConnect({ host: "127.0.0.1", port: fixturePort }),
  });
  const proxyAddress = await egressProxy.listen();
  const browserInput = {
    protocolVersion: 1,
    requestId: randomUUID(),
    hostname,
  };

  let observation;
  try {
    observation = await observePrivacyBehavior(browserInput, {
      proxyUrl: `http://127.0.0.1:${proxyAddress.port}`,
      signal: AbortSignal.timeout(120_000),
      launchBrowser: async (launchOptions) => {
        const browser = await chromium.launch({
          ...launchOptions,
          headless: true,
          args: [...(launchOptions.args ?? []), "--no-sandbox", "--disable-background-networking", "--disable-dev-shm-usage"],
        });
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async (options) => {
          const context = await newContext({ ...options, ignoreHTTPSErrors: true });
          context.on("requestfailed", (request) => {
            let requestHostname = "unknown";
            try { requestHostname = new URL(request.url()).hostname; } catch { /* Safe diagnostic fallback. */ }
            browserRequestFailures.push({ hostname: requestHostname, error: request.failure()?.errorText ?? "unknown" });
          });
          return context;
        };
        return browser;
      },
    });
  } finally {
    await egressProxy.close();
    await new Promise((resolve, reject) => httpsServer.close((error) => error ? reject(error) : resolve()));
  }

  if (
    observation.status !== "complete" ||
    observation.vendorControlCoverage !== "complete" ||
    observation.vendorControls.length !== 1 ||
    observation.vendorControls[0]?.provider !== "Google Analytics" ||
    observation.vendorControls[0]?.status !== "evaluated" ||
    observation.vendorControls[0]?.disabled !== true ||
    observation.vendorControls[0]?.persistedDisabled !== true ||
    observation.accept.withdrawal?.status !== "evaluated" ||
    observation.accept.withdrawal?.withdrawalPersistedAfterReload !== true ||
    !observation.accept.phaseEvidence.networkRequests.some((request) => request.phaseAtStart === "after_withdrawal_reload") ||
    observation.vendorControls[0]?.signalHostsAfterDisable.includes("www.google-analytics.com") ||
    observation.vendorControls[0]?.cookiesAfterDisable.some(({ name }) => name.startsWith("_ga")) ||
    !observation.initial.phaseEvidence.networkRequests.some((request) =>
      request.hostname === hostname && request.responseStatus === 302 && request.redirectToHostname === redirectHostname) ||
    !observation.initial.phaseEvidence.networkRequests.some((request) =>
      request.hostname === redirectHostname && request.redirectedFromHostname === hostname && request.responseStatus === 200)
  ) {
    process.stderr.write(`${JSON.stringify({
      error: "privacy_browser_fixture_smoke_failed",
      status: observation.status,
      initial: {
        status: observation.initial.status,
        pageLoaded: observation.initial.pageLoaded,
        consentPromptDetected: observation.initial.consentPromptDetected,
      },
      requestCount: observation.requestCount,
      vendorControlCoverage: observation.vendorControlCoverage,
      vendorControlCount: observation.vendorControlCount,
      bannerDetected: observation.bannerDetected,
      candidatesEvaluated: observation.candidatesEvaluated,
      withdrawal: observation.accept.withdrawal ? {
        status: observation.accept.withdrawal.status,
        reasonCode: observation.accept.withdrawal.reasonCode,
        persisted: observation.accept.withdrawal.withdrawalPersistedAfterReload,
      } : null,
      redirects: observation.initial.phaseEvidence.networkRequests
        .filter(({ redirectToHostname, redirectedFromHostname }) => redirectToHostname || redirectedFromHostname)
        .map(({ hostname: requestHostname, responseStatus, redirectToHostname, redirectedFromHostname, blockedByAudit, failed }) => ({
          hostname: requestHostname,
          responseStatus,
          redirectToHostname,
          redirectedFromHostname,
          blockedByAudit,
          failed,
        })),
      requestFailures: browserRequestFailures,
      egressProxyStats: egressProxy.stats(),
      vendorControls: observation.vendorControls.map(({ provider, status, toggleCount, disabled, persistedDisabled }) => ({
        provider,
        status,
        toggleCount,
        disabled,
        persistedDisabled,
      })),
    })}\n`);
    process.exitCode = 1;
  } else {
    process.stdout.write("Chromium consent, cross-host redirects, and provider-control fixture passed with network disabled.\n");
  }
}

void main().catch((error) => {
  const code = error instanceof Error ? error.message.slice(0, 100) : "unknown_error";
  process.stderr.write(`${JSON.stringify({ error: "privacy_browser_fixture_smoke_failed", code })}\n`);
  process.exitCode = 1;
});

const FIXTURE_HTML = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Solistos fixture</title></head>
<body><main><h1>Portada de prueba</h1><div id="consent"></div></main>
<script>
(() => {
  const choiceKey = "fixture-choice";
  const providerKey = "fixture-google-analytics";
  let accepted = localStorage.getItem(choiceKey) === "accept";
  let rejected = localStorage.getItem(choiceKey) === "reject";
  let analyticsEnabled = localStorage.getItem(providerKey) !== "off";
  const root = document.querySelector("#consent");
  const sendAnalytics = () => fetch("https://www.google-analytics.com/g/collect").catch(() => undefined);
  const render = () => {
    if (accepted || rejected) {
      root.innerHTML = '<button type="button">Preferencias</button>';
      root.querySelector("button").addEventListener("click", showPreferences);
      return;
    }
    root.innerHTML = '<button type="button">Aceptar todo</button><button type="button">Rechazar todo</button><button type="button">Preferencias</button>';
    const [accept, reject, preferences] = root.querySelectorAll("button");
    accept.addEventListener("click", () => {
      accepted = true;
      localStorage.setItem(choiceKey, "accept");
      render();
      if (analyticsEnabled) {
        document.cookie = "_ga=fixture; Path=/; SameSite=Lax";
        void sendAnalytics();
      }
    });
    reject.addEventListener("click", () => {
      rejected = true;
      localStorage.setItem(choiceKey, "reject");
      render();
    });
    preferences.addEventListener("click", showPreferences);
  };
  function showPreferences() {
    root.innerHTML = '<ul><li><label><input type="checkbox"><span>Google Analytics — Interés legítimo</span></label></li></ul><button type="button">Guardar preferencias</button>';
    const toggle = root.querySelector('input[type="checkbox"]');
    toggle.checked = analyticsEnabled;
    toggle.addEventListener("change", () => {
      analyticsEnabled = toggle.checked;
      if (!analyticsEnabled) document.cookie = "_ga=; Path=/; Max-Age=0; SameSite=Lax";
    });
    root.querySelector("button").addEventListener("click", () => {
      localStorage.setItem(providerKey, analyticsEnabled ? "on" : "off");
      render();
    });
  }
  render();
})();
</script></body></html>`;
