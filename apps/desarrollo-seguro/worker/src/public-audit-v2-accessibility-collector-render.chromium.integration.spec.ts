import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";
import { launchPublicAuditV2PerformanceBrowser } from "./public-audit-v2-performance-collector-playwright.js";

/* Páginas que se pintan después de `load` (una pantalla de carga primero): se mide la página, no la espera. */

const chromiumAvailable = existsSync(chromium.executablePath());
const HOST = "ds-fixture.example.com";
const CHECKS = ["image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing"] as const;

const shell = (script: string) => `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>App</title></head>
<body><div id="app"><img src="/logo.png" alt="Cargando"></div><script>${script}</script></body></html>`;
const RENDER = `document.getElementById("app").innerHTML = '<h1>Formulario</h1><input type="text"><a href="/x">Contacto</a>'`;
const PAGES: Record<string, string> = {
  // Pide la vista después de `load`, como una aplicación que carga sus módulos al arrancar.
  "/tras-peticion": shell(`addEventListener("load", () => fetch("/datos").then(() => { ${RENDER} }))`),
  "/tras-temporizador": shell(`setTimeout(() => { ${RENDER} }, 1500)`),
  "/nunca": shell(""),
};

describe.skipIf(!chromiumAvailable && process.env.CI === undefined)("colector de accesibilidad: espera a que la página se pinte", () => {
  let server: Server;
  let browser: Browser;

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === "/datos") return void setTimeout(() => response.writeHead(200).end("{}"), 800);
      const html = PAGES[request.url ?? ""];
      if (html === undefined) return void response.writeHead(404).end();
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    browser = await launchPublicAuditV2PerformanceBrowser({
      proxyUrl: "http://127.0.0.1:3128",
      launcher: () => chromium.launch({ headless: true, args: ["--no-sandbox", `--host-resolver-rules=MAP ${HOST}:80 127.0.0.1:${port}`] }),
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  }, 60_000);

  async function states(path: string) {
    const run = createPlaywrightAccessibilityLoadRunner({
      browser, targetUrl: `http://${HOST}${path}`, now: () => Date.parse("2026-12-26T10:00:00.000Z"), timeoutMs: 15_000,
    });
    return (await run("mobile", 1, CHECKS)).map((result) => result.state);
  }

  it.each(["/tras-peticion", "/tras-temporizador"])("%s: mide lo pintado", async (path) => {
    expect(await states(path)).toEqual(["not_evaluable", "evaluated_issue", "evaluated_pass"]);
  }, 60_000);

  it("si no llega a pintarse, los nombres quedan sin medir", async () => {
    expect(await states("/nunca")).toEqual(["not_evaluable", "not_evaluable", "not_evaluable"]);
  }, 60_000);
});
