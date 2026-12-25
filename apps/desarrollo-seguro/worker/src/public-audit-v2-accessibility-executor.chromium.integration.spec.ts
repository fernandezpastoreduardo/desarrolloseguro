import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpsServer, type Server } from "node:https";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runPublicAuditV2BrowserExecutor, PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES } from "./public-audit-v2-browser-executor-entrypoint.js";
import { runPublicAuditV2AccessibilityRun } from "./public-audit-v2-accessibility-run.js";
import { ACCESSIBILITY_STAGE_BUDGET } from "./public-audit-v2-accessibility-budget.js";
import { parsePublicAuditV2AccessibilityRunOutputText, serializePublicAuditV2BrowserRunInput } from "./public-audit-v2-browser-run-contract.js";

/*
 * Recorrido del ejecutor V2 con entrada de accesibilidad y Chromium real (imagen de producción del navegador). La entrada
 * exige https; el fixture sirve HTTPS en el 443 de loopback con certificado autofirmado temporal y se pide por un nombre
 * que el contenedor resuelve a 127.0.0.1 (`--add-host`). El lanzador de prueba no usa el proxy de egreso (no hay red) y
 * acepta el certificado autofirmado; el resto del camino es el de producción.
 */

const chromiumAvailable = existsSync(chromium.executablePath());
import { createServer as createProbeServer } from "node:net";

/** Estos specs sirven el fixture en 127.0.0.1:80; donde ese puerto no se puede abrir (p. ej. macOS) se omiten. */
const fixturePortAvailable = await new Promise<boolean>((resolve) => {
  const probe = createProbeServer();
  probe.once("error", () => resolve(false));
  probe.listen(80, "127.0.0.1", () => probe.close(() => resolve(true)));
});

const FIXTURE_HOST = "ds-fixture.example.com";
const REQUEST_ID = "123e4567-e89b-42d3-a456-426614174030";
const PROXY_URL = "http://10.0.0.5:3128";
const OBSERVED_AT = "2026-12-24T10:00:00.000Z";

const CLEAN = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Portada</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head><body>
<img src="/logo.png" alt="Logotipo"><label for="n">Nombre</label><input id="n" type="text">
<a href="/contacto">Contacto</a><button>Buscar</button></body></html>`;

const BAD = `<!doctype html><html><head><meta charset="utf-8"><title>   </title>
<meta name="viewport" content="width=device-width, user-scalable=no"></head><body>
<img src="/foto.jpg"><input type="text"><a href="/icono"><img src="/x.png" alt=""></a>
<div hidden><input type="text"></div></body></html>`;

describe.skipIf(!chromiumAvailable || !fixturePortAvailable)("ejecutor V2 de accesibilidad con Chromium real", () => {
  let server: Server;
  let tlsDirectory: string;
  let browserLauncher: () => Promise<import("playwright").Browser>;

  beforeAll(async () => {
    tlsDirectory = mkdtempSync(join(tmpdir(), "acc1-accessibility-executor-"));
    const keyPath = join(tlsDirectory, "fixture.key");
    const certPath = join(tlsDirectory, "fixture.crt");
    execFileSync("/usr/bin/openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", `/CN=${FIXTURE_HOST}`, "-addext", `subjectAltName=DNS:${FIXTURE_HOST}`,
      "-keyout", keyPath, "-out", certPath,
    ], { stdio: "ignore" });
    server = createHttpsServer({ key: readFileSync(keyPath), cert: readFileSync(certPath) }, (request, response) => {
      if (request.url === "/clean") return send(response, 200, CLEAN);
      if (request.url === "/bad") return send(response, 200, BAD);
      response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(443, "127.0.0.1", resolve));
    browserLauncher = () => chromium.launch({ headless: true, args: ["--no-sandbox", "--ignore-certificate-errors"] });
  }, 60_000);

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
    rmSync(tlsDirectory, { recursive: true, force: true });
  }, 60_000);

  async function execute(path: string, stageTimeoutMs?: number) {
    const lines: string[] = [];
    const line = serializePublicAuditV2BrowserRunInput({
      protocolVersion: 1,
      requestId: REQUEST_ID,
      targetUrl: `https://${FIXTURE_HOST}${path}`,
      budget: ACCESSIBILITY_STAGE_BUDGET,
      accessibility: true,
    });
    const exitCode = await runPublicAuditV2BrowserExecutor({
      readInput: async () => line,
      writeLine: (written) => lines.push(written),
      proxyUrl: PROXY_URL,
      observe: vi.fn(),
      measurePerformance: vi.fn(),
      measureAccessibility: (options) => runPublicAuditV2AccessibilityRun({
        ...options,
        launcher: () => browserLauncher(),
        observedAt: () => OBSERVED_AT,
        ...(stageTimeoutMs === undefined ? {} : { stageTimeoutMs }),
      }),
    });
    return { exitCode, lines };
  }

  it("una página limpia devuelve dos filas medidas en una sola línea", async () => {
    const { exitCode, lines } = await execute("/clean");

    expect(exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(lines).toHaveLength(1);
    const output = parsePublicAuditV2AccessibilityRunOutputText(lines[0]!, { requestId: REQUEST_ID });
    expect(output.accessibilityMeasurements.map((row) => row.status)).toEqual(["measured", "measured"]);
  });

  it("una página con incidencias confirma la incidencia en las dos cargas de cada perfil", async () => {
    const { lines } = await execute("/bad");

    const output = parsePublicAuditV2AccessibilityRunOutputText(lines[0]!, { requestId: REQUEST_ID });
    for (const row of output.accessibilityMeasurements) {
      expect(row.status).toBe("measured");
      expect(row.noIssuesPublished).toBe(false);
    }
  });

  it("si el presupuesto de tiempo de la etapa se agota, las filas quedan «No evaluada» y la salida sigue siendo válida", async () => {
    const { exitCode, lines } = await execute("/clean", 1);

    expect(exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    const output = parsePublicAuditV2AccessibilityRunOutputText(lines[0]!, { requestId: REQUEST_ID });
    expect(output.accessibilityMeasurements.map((row) => row.status)).toEqual(["not_measured_failed", "not_measured_failed"]);
  });
});

function send(response: import("node:http").ServerResponse, status: number, body: string): void {
  response.writeHead(status, { "content-type": "text/html; charset=utf-8" });
  response.end(body);
}
