import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import { createConnection, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserProcessorFromCoordinator } from "./public-audit-v2-browser-processor-from-coordinator.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import {
  PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES,
  runPublicAuditV2BrowserExecutor,
} from "./public-audit-v2-browser-executor-entrypoint.js";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  parsePublicAuditV2BrowserRunInputText,
  parsePublicAuditV2BrowserRunOutputText,
  PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
} from "./public-audit-v2-browser-run-contract.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";

/*
 * Recorrido V2 de navegador, de extremo a extremo y sin Docker (W6):
 *   cliente del coordinador -> transporte simulado que ejecuta de verdad el entrypoint V2 (entrada validada,
 *   observación con Chromium real, salida validada) -> procesador con navegador -> hechos, anotación y hallazgo legal.
 * Sustitutos, declarados: la línea base de red (DNS, TLS, HTTP) se simula con checks válidos porque este entorno no
 * resuelve red; la navegación, el proxy de salida y el certificado del fixture son reales (loopback). El certificado
 * es autofirmado, generado en un directorio temporal durante la prueba, y el lanzador de pruebas añade
 * --ignore-certificate-errors: nada de eso existe en producción.
 */

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174001", hostname: "scan-fixture.example.net", profileVersion: "public-audit-v1",
  targetUrl: "https://scan-fixture.example.net/", leaseToken: "123e4567-e89b-42d3-a456-426614174002",
  analysisId: "123e4567-e89b-42d3-a456-426614174003",
};
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "stats.example.net";
const SECRET_COOKIE = "ds-secret-cookie-value-7f3a";
const SECRET_TRACKER_COOKIE = "ds-secret-tracker-cookie-44e1";
const SECRET_STORAGE = "ds-secret-storage-value-91bc";
const SECRET_QUERY = "ds-secret-query-value-55";
const SETTLE_MS = 200;
const PIXEL = Buffer.from("GIF89a");
const chromiumAvailable = existsSync(chromium.executablePath());
const opensslAvailable = (() => {
  try {
    execFileSync("openssl", ["version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const CATALOG = createPublicAuditTrackerCatalogV2({
  curated: [{
    providerId: "synthetic-analytics", provider: "Synthetic Analytics", category: "analytics",
    hostnames: [TRACKER_HOST], cookieNames: ["_sa"], firstPartyNames: [],
    sourceUrl: "https://example.net/docs", reviewedAt: "2026-12-16",
  }],
  seed: createPrivacyTrackerSeed(new Set(["seed-tracker.example.com"])),
  catalogVersion: "synthetic-catalog-v1",
});

const GOOD_NETWORK: ScanCheck[] = [
  { controlId: "DS-DNS-01", evidence: { addressClass: "public", aRecordCount: 1, aaaaRecordCount: 0 } },
  { controlId: "DS-TLS-01", evidence: { protocol: "TLSv1.3", certificateValid: true, hostnameMatches: true } },
  { controlId: "DS-HTTP-01", evidence: { statusCode: 200, redirectedToHttps: true, finalScheme: "https" } },
  { controlId: "DS-HDR-01", evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: false } },
] as unknown as ScanCheck[];

/** Lo que cada etapa del recorrido dejó registrado, para comprobarlo por separado. */
type Trace = { inputLine?: string; exitCode?: number; outputLine?: string; proxiedHosts: string[] };

describe.skipIf(!chromiumAvailable || !opensslAvailable)("public audit V2 browser wiring: end-to-end without Docker", () => {
  let certificateDirectory: string;
  let certificate: { key: Buffer; cert: Buffer };
  const servers: Array<Server | HttpsServer> = [];

  beforeAll(() => {
    certificateDirectory = mkdtempSync(join(tmpdir(), "ds-v2-wiring-"));
    const keyPath = join(certificateDirectory, "key.pem");
    const certPath = join(certificateDirectory, "cert.pem");
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath, "-days", "2",
      "-subj", `/CN=${FIXTURE_HOST}`,
      "-addext", `subjectAltName=DNS:${FIXTURE_HOST},DNS:${TRACKER_HOST}`,
    ], { stdio: "ignore" });
    certificate = { key: readFileSync(keyPath), cert: readFileSync(certPath) };
  });

  afterEach(async () => {
    for (const server of servers.splice(0)) await closeServer(server);
  });

  afterAll(() => {
    rmSync(certificateDirectory, { recursive: true, force: true });
  });

  /** Fixture HTTPS local: la portada y el píxel de terceros (que fija una cookie de seguimiento). */
  async function startFixture(): Promise<number> {
    const fixture = createHttpsServer(certificate, (request, response) => {
      const path = new URL(request.url ?? "/", "https://fixture.invalid").pathname;
      if (path === "/pixel.gif") {
        response.writeHead(200, {
          "content-type": "image/gif",
          "set-cookie": `_sa=${SECRET_TRACKER_COOKIE}; Path=/; Secure; SameSite=None`,
        });
        response.end(PIXEL);
        return;
      }
      if (path === "/") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_public_session=${SECRET_COOKIE}; Path=/; Secure; HttpOnly; SameSite=Lax`,
        });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>localStorage.setItem("ds_public_key", "${SECRET_STORAGE}"); sessionStorage.setItem("ds_session_key", "${SECRET_STORAGE}");</script>
<img alt="" src="https://${TRACKER_HOST}/pixel.gif?uid=${SECRET_QUERY}"></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(fixture);
    return listen(fixture);
  }

  /** Proxy de salida de loopback: solo túneles CONNECT a 443, cada destino se anota y se reenvía al fixture. */
  async function startTunnelProxy(fixturePort: number, trace: Trace): Promise<number> {
    const proxy = createHttpServer((_request, response) => {
      response.writeHead(403);
      response.end();
    });
    proxy.on("connect", (request, clientSocket, head) => {
      const [host = "", port = ""] = (request.url ?? "").split(":");
      trace.proxiedHosts.push(host);
      if (port !== "443") {
        clientSocket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        return;
      }
      const upstream = createConnection({ host: "127.0.0.1", port: fixturePort }, () => {
        clientSocket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        upstream.write(head);
        upstream.pipe(clientSocket);
        clientSocket.pipe(upstream);
      });
      upstream.on("error", () => clientSocket.destroy());
      clientSocket.on("error", () => upstream.destroy());
    });
    servers.push(proxy);
    return listen(proxy);
  }

  /** Lanzador de pruebas: Chromium real con la aceptación del certificado autofirmado del fixture. */
  const testLauncher: BrowserLauncher = (options) => chromium.launch({
    ...options, args: [...options.args, "--ignore-certificate-errors"],
  });

  /**
   * Transporte simulado del coordinador: ejecuta de verdad el entrypoint V2 con la misma proxyUrl que fijaría el
   * coordinador y con la observación real. Registra la línea de entrada y la de salida de cada etapa.
   */
  function coordinatorExchange(proxyUrl: string, trace: Trace): PublicAuditV2BrowserCoordinatorExchange {
    return async (line) => {
      trace.inputLine = line;
      let outputLine = "";
      trace.exitCode = await runPublicAuditV2BrowserExecutor({
        readInput: async () => line,
        writeLine: (written) => {
          outputLine = written;
        },
        proxyUrl,
        observe: (options) => observePublicAuditV2BeforeChoice({
          ...options, signal: new AbortController().signal, launcher: testLauncher, settleMs: SETTLE_MS,
        }),
      });
      trace.outputLine = outputLine;
      return outputLine;
    };
  }

  function buildProcessor(exchange: PublicAuditV2BrowserCoordinatorExchange) {
    const onProgress = vi.fn();
    const processor = createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: { execute: vi.fn(async () => ({ checks: GOOD_NETWORK })) } as never,
      coordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
      catalog: CATALOG,
      onProgress,
      exchange,
    });
    return { processor, onProgress };
  }

  it("runs the whole path on Chromium through the proxy and checks every stage, ending in the published facts", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture();
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const { processor, onProgress } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace));

    const result = await processor.execute(CLAIM, new AbortController().signal);

    // 1. Entrada: una línea, cuatro claves, validada por el contrato; ninguna proxyUrl viaja desde el worker.
    if (trace.inputLine === undefined) throw new Error("stage input was not reached");
    expect(trace.inputLine.endsWith("\n")).toBe(true);
    expect(Object.keys(JSON.parse(trace.inputLine) as object).sort()).toEqual(["budget", "protocolVersion", "requestId", "targetUrl"]);
    expect(parsePublicAuditV2BrowserRunInputText(trace.inputLine).targetUrl).toBe(CLAIM.targetUrl);

    // 2. Observación: Chromium salió por el proxy y los hechos llegaron con sus valores descartados.
    expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(trace.proxiedHosts).toEqual(expect.arrayContaining([FIXTURE_HOST, TRACKER_HOST]));

    // 3. Salida: una línea validada frente a la petición, dentro del tope.
    if (trace.outputLine === undefined) throw new Error("stage output was not reached");
    expect(Buffer.byteLength(trace.outputLine, "utf8")).toBeLessThanOrEqual(PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES);
    const output = parsePublicAuditV2BrowserRunOutputText(trace.outputLine, { requestId: requestIdOf(trace.inputLine), targetUrl: CLAIM.targetUrl });
    const observation: PublicAuditV2BrowserObservation = output.observation;
    expect(observation).toMatchObject({ status: "observed", failureCode: null, requestedHostname: FIXTURE_HOST });
    expect(observation.cookies).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "_sa", domain: TRACKER_HOST, setBy: "unknown" }),
      expect.objectContaining({ name: "ds_public_session", domain: FIXTURE_HOST, httpOnly: true }),
    ]));
    expect(observation.webStorage).toEqual(expect.arrayContaining([
      { storageKind: "local_storage", keyName: "ds_public_key", hostname: FIXTURE_HOST },
    ]));
    expect(observation.thirdPartyRequests).toEqual(expect.arrayContaining([
      expect.objectContaining({ hostname: TRACKER_HOST, resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true }),
    ]));

    // 4. Anotación de reconocimiento y 5. hallazgo legal: el resultado publicado lo lleva; ningún valor.
    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    expect(result).not.toHaveProperty("browserDiagnostic");
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(JSON.stringify(result.captureFacts)).toContain("synthetic-analytics");
    const findings = (result.report as { findings: Array<{ classification: string; findingCode: string; status: string }> }).findings;
    expect(findings.filter(({ classification }) => classification === "legal")).toEqual([expect.objectContaining({
      findingCode: "tracking_storage_before_choice", status: "accredited",
    })]);
    expect((result.report as { summaryCode: string }).summaryCode).toBe("confirmed_legal_violation");
    expect(onProgress.mock.calls.map(([event]) => event)).toEqual([
      { stage: "navigation", code: "started" },
      { stage: "deterministic_checks", code: "completed" },
      { stage: "capture", code: "completed" },
      { stage: "assembly", code: "completed" },
    ]);
    const published = publishedText(result);
    for (const secret of [SECRET_COOKIE, SECRET_TRACKER_COOKIE, SECRET_STORAGE, SECRET_QUERY]) {
      expect(published).not.toContain(secret);
    }
  });

  it("publishes the closed capture cause and a closed diagnosis when the proxy cannot be reached", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const closedPort = await unusedPort();
    const { processor, onProgress } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${closedPort}`, trace));

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
    expect(trace.proxiedHosts).toEqual([]);
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result.browserDiagnostic?.codes).toHaveLength(1);
    // Chromium no alcanza el proxy: la navegación falla con su código cerrado, sin detalle de red en el informe.
    expect(result.browserDiagnostic).toEqual({ codes: ["navigation_failed"] });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
    expect(timelineCause(result)).toBe("capture_protocol_failed");
    expect(publishedText(result)).not.toContain("navigation_failed");
  });

  it("keeps the coordinator response contract and reports the closed issue when the output is tampered", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture();
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const honest = coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace);
    const tampered: PublicAuditV2BrowserCoordinatorExchange = async (line, signal) => {
      const text = await honest(line, signal);
      const value = JSON.parse(text) as { observation: { requestedHostname: string } };
      value.observation.requestedHostname = "otro.example.net";
      return `${JSON.stringify(value)}\n`;
    };
    const { processor, onProgress } = buildProcessor(tampered);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["coordinator_response_invalid", "output_hostname_mismatch"] } });
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
    expect(timelineCause(result)).toBe("capture_observation_incomplete");
    expect(publishedText(result)).not.toContain("output_hostname_mismatch");
    expect(publishedText(result)).not.toContain("otro.example.net");
  });

  it("reports coordinator_unreachable without any browser run when the transport is down", async () => {
    const down: PublicAuditV2BrowserCoordinatorExchange = async () => {
      throw new Error("coordinator_unavailable");
    };
    const { processor, onProgress } = buildProcessor(down);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    expect(result).toMatchObject({ browserDiagnostic: { codes: ["coordinator_unreachable"] } });
    expect(timelineCause(result)).toBe("capture_observation_incomplete");
    expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
    expect(publishedText(result)).not.toContain("coordinator_unreachable");
  });
});

function requestIdOf(inputLine: string): string {
  return (JSON.parse(inputLine) as { requestId: string }).requestId;
}

/** Texto de los artefactos que llegan a persistencia y al informe: el diagnóstico interno queda fuera. */
function publishedText(result: PublicAuditProcessorResultV2): string {
  if (result.outcome !== "incomplete") return JSON.stringify(result);
  return JSON.stringify({ run: result.run, captureFacts: result.captureFacts, report: result.report });
}

function timelineCause(result: PublicAuditProcessorResultV2): string | undefined {
  if (result.outcome !== "incomplete") return undefined;
  const timeline = (result.report as { timeline: Array<{ stage: string; causeCode?: string }> }).timeline;
  return timeline.find(({ stage }) => stage === "capture")?.causeCode;
}

async function unusedPort(): Promise<number> {
  const server = createHttpServer();
  const port = await listen(server);
  await closeServer(server);
  return port;
}

function listen(server: Server | HttpsServer): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      resolve(address.port);
    });
  });
}

function closeServer(server: Server | HttpsServer): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
