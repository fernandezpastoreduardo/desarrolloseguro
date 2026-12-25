import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core";
import type { AddressInfo } from "node:net";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";
import { runPublicAuditV2AccessibilityStage } from "./public-audit-v2-accessibility-stage.js";
import { launchPublicAuditV2PerformanceBrowser } from "./public-audit-v2-performance-collector-playwright.js";

/*
 * Chromium real (Playwright) contra fixtures HTTP en loopback. Sin proxy de egreso y sin red externa: el lanzador
 * inyectado ignora el proxy porque el fixture vive en 127.0.0.1. Las páginas son sintéticas.
 */

const chromiumAvailable = existsSync(chromium.executablePath());
/** Nombres ficticios que Chromium resuelve con `--host-resolver-rules`: ni puerto 80, ni `--add-host`, ni red. */
const FIXTURE_HOST = "ds-fixture.example.com";
const DOWN_HOST = "ds-down.example.com";
const UNRESOLVED_HOST = "ds-nodns.example.com";

const CLEAN = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Portada</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<img src="/logo.png" alt="Logotipo"><label for="n">Nombre</label><input id="n" type="text">
<a href="/contacto">Contacto</a><button>Buscar</button></body></html>`;

const BAD = `<!doctype html><html><head><meta charset="utf-8"><title>   </title>
<meta name="viewport" content="width=device-width, user-scalable=no"></head><body>
<img src="/foto.jpg"><input type="text"><a href="/icono"><img src="/x.png" alt=""></a>
<div hidden><input type="text"></div></body></html>`;

// En CI no se omite: sin Chromium, falla.
describe.skipIf(!chromiumAvailable && process.env.CI === undefined)("colector de accesibilidad V2 con Chromium real", () => {
  let server: Server;
  let base: string;
  let browser: Browser;

  beforeAll(async () => {
    server = createServer((request, response) => {
      if (request.url === "/clean") return send(response, 200, CLEAN);
      if (request.url === "/bad") return send(response, 200, BAD);
      if (request.url === "/wall") return send(response, 500, "<html><body>error</body></html>");
      response.writeHead(404).end();
    });
    // La puerta de peticiones solo admite nombres con punto y no reservados, en los puertos 80 y 443 (no IP literales):
    // la URL va al 80 del nombre ficticio y Chromium la lleva al puerto libre del fixture.
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const rules = [`MAP ${FIXTURE_HOST}:80 127.0.0.1:${port}`, `MAP ${DOWN_HOST}:80 127.0.0.1:1`, `MAP ${UNRESOLVED_HOST} ~NOTFOUND`];
    base = `http://${FIXTURE_HOST}`;
    browser = await launchPublicAuditV2PerformanceBrowser({
      proxyUrl: "http://127.0.0.1:3128",
      launcher: () => chromium.launch({ headless: true, args: ["--no-sandbox", `--host-resolver-rules=${rules.join(", ")}`] }),
    });
  }, 60_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  }, 60_000);

  function runnerFor(path: string) {
    return createPlaywrightAccessibilityLoadRunner({
      browser,
      targetUrl: `${base}${path}`,
      now: () => Date.parse("2026-12-24T10:00:00.000Z"),
      timeoutMs: 20_000,
    });
  }

  it.each([["sin resolución DNS", UNRESOLVED_HOST], ["conexión rechazada", DOWN_HOST]])(
    "%s: la causa es el fallo de navegación, nunca un error del servidor", async (_name, host) => {
      const load = await createPlaywrightAccessibilityLoadRunner({
        browser, targetUrl: `http://${host}/`, now: () => Date.parse("2026-12-24T10:00:00.000Z"), timeoutMs: 20_000,
      })("mobile", 1, PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1);
      expect(JSON.stringify(load)).toContain('"navigation_failed"');
      expect(JSON.stringify(load)).not.toContain("server_error");
    }, 60_000);

  it("una página limpia mide ambos perfiles sin incidencias", async () => {
    const result = await runPublicAuditV2AccessibilityStage({
      targetUrl: `${base}/clean`,
      observedAt: () => "2026-12-24T10:00:00.000Z",
      runLoad: runnerFor("/clean"),
    });
    for (const row of result.accessibilityMeasurements) {
      expect(row.status).toBe("measured");
      expect(row.checks.every((check) => check.state === "no_issue_published")).toBe(true);
      expect(row.noIssuesPublished).toBe(true);
    }
  }, 120_000);

  it("una página con fallos confirma en las dos cargas las incidencias detectadas", async () => {
    const result = await runPublicAuditV2AccessibilityStage({
      targetUrl: `${base}/bad`,
      observedAt: () => "2026-12-24T10:00:00.000Z",
      runLoad: runnerFor("/bad"),
    });
    const mobile = result.accessibilityMeasurements[0];
    expect(mobile?.status).toBe("measured");
    const states = Object.fromEntries((mobile?.checks ?? []).map((check) => [check.code, check.state]));
    expect(states.language_not_declared).toBe("confirmed_issue");
    expect(states.page_title_missing).toBe("confirmed_issue");
    expect(states.image_text_alternative_missing).toBe("confirmed_issue");
    expect(states.viewport_zoom_restricted).toBe("confirmed_issue");
    expect(mobile?.checks.find((check) => check.code === "image_text_alternative_missing")?.counts).toEqual({ images: 1 });
    expect(mobile?.noIssuesPublished).toBe(false);
  }, 120_000);

  it("un error HTTP del sitio deja las comprobaciones no evaluadas, sin fallar la medición", async () => {
    const result = await runPublicAuditV2AccessibilityStage({
      targetUrl: `${base}/wall`,
      observedAt: () => "2026-12-24T10:00:00.000Z",
      runLoad: runnerFor("/wall"),
    });
    const desktop = result.accessibilityMeasurements[1];
    expect(desktop?.status).toBe("measured");
    expect(desktop?.checks.every((check) => check.state === "not_evaluated")).toBe(true);
    expect(desktop?.noIssuesPublished).toBe(false);
  }, 120_000);
});

function send(response: import("node:http").ServerResponse, status: number, body: string): void {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  response.end(body);
}
