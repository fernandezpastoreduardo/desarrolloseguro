import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer as createHttpServer, type Server } from "node:http";
import { createServer as createHttpsServer, type Server as HttpsServer } from "node:https";
import { createConnection, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { createPublicAuditV2TransportProcessor } from "./public-audit-v2-transport-processor.js";
import {
  createPublicAuditCausalValidationV1,
  parsePublicAuditPublishedReportV2,
  type PublicAuditRunV2,
} from "@desarrolloseguro/core";
import type { ScanCheck } from "@desarrolloseguro/persistence";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { parseProcessorResult } from "./public-audit-worker-loop-v2.js";
import { createPublicAuditV2BrowserProcessorFromCoordinator } from "./public-audit-v2-browser-processor-from-coordinator.js";
import { runPublicAuditV2PerformanceRun } from "./public-audit-v2-performance-run.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import {
  PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES,
  runPublicAuditV2BrowserExecutor,
} from "./public-audit-v2-browser-executor-entrypoint.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";
import {
  parsePublicAuditV2BrowserRunInputText,
  parsePublicAuditV2BrowserRunOutputText,
  PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES,
} from "./public-audit-v2-browser-run-contract.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";

/*
 * Recorrido V2 de navegador, de extremo a extremo y sin Docker (W6 y especificación de carga completa):
 *   observación con Chromium real -> ejecutor (entrada y salida validadas) -> cliente del coordinador -> procesador
 *   -> agregado -> informe publicado, parseado con el parser público V2.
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
const TRACKER_URL = `https://${TRACKER_HOST}`;
const SECRET_COOKIE = "ds-secret-cookie-value-7f3a";
const SECRET_TRACKER_COOKIE = "ds-secret-tracker-cookie-44e1";
const SECRET_STORAGE = "ds-secret-storage-value-91bc";
const SECRET_QUERY = "ds-secret-query-value-55";
/** Ventana de reposo corta: los casos completos terminan en fracciones de segundo. */
const QUIET_WINDOW_MS = 200;
/** Plazo de reposo corto para los casos de carga incompleta. */
const QUIET_MAX_WAIT_MS = 1_500;
/** Presupuesto total corto: cada caso dura pocos segundos aunque algo quede colgado. */
const SHORT_TIMEOUT_MS = 8_000;
/** Respuesta de la petición tardía: cerrada 800 ms después de `load` (la petición sale a los 300 ms). */
const LATE_RESPONSE_MS = 500;
const LATE_REQUEST_DELAY_MS = 300;
/** Espera corta para dar por colgado a un tercero en el banco (en producción, 10 s). */
const HUNG_AFTER_MS = 1_500;
const PIXEL = Buffer.from("GIF89a");
const CAUSAL = createPublicAuditCausalValidationV1();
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
    sourceUrl: "https://example.net/docs", sourceVerifiedAt: "2026-12-16", referenceProvider: "Proveedor sintético", referencePurpose: null, referenceDuration: null,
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

/** Claves de nivel superior del informe publicado V2 que se comparan entre casos: el contrato público no cambia. */
const PUBLISHED_REPORT_KEYS = [
  "coverage", "dataFlows", "deterministicMeasurements", "diagnostics", "legalConsequences", "limitations",
  "navigationEvents", "navigationEventsVersion", "policyVersion", "recipientObservationStatus", "reportId",
];

/** Lo que cada etapa del recorrido dejó registrado, para comprobarlo por separado. */
type Trace = {
  inputLine?: string; exitCode?: number; outputLine?: string; proxiedHosts: string[];
  /** Ejecución de rendimiento aparte (tarea 7b): solo existe si el procesador la pidió. */
  performanceInputLine?: string; performanceOutputLine?: string;
};
/** Comportamiento de la portada de fixture: cada modo prepara un caso del recorrido. */
type FixtureMode = "complete" | "hanging_third_party" | "server_error" | "late_request" | "blocked_post" | HungMode;
/** Banco del tercero colgado (`public-audit-v2-third-party-hung.md`, §5.1 y §5.2): un script asíncrono que no responde. */
type HungMode = keyof typeof HUNG_SCRIPT_HOSTS;
const HUNG_SCRIPT_HOSTS = {
  hung_consent_manager: "cmp.consent-manager.example.org",
  hung_advertising: "ads.network.example.org",
  hung_first_request_only: "tags.slow-once.example.org",
  hung_own_site: "scan-fixture.example.net",
} as const;
/** Valores cortos inyectados en la observación; el presupuesto de contrato sigue siendo el de producción. */
type Timing = { timeoutMs?: number; quietMaxWaitMs?: number; hungThirdPartyAfterMs?: number };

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

  /**
   * Fixture HTTPS local: la portada y los recursos de terceros. Cada modo cambia solo la conducta de la portada o de
   * las peticiones que dispara; el píxel de terceros fija siempre una cookie de seguimiento.
   */
  async function startFixture(mode: FixtureMode): Promise<number> {
    let scriptRequests = 0;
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
      if (path === "/tag.js") {
        scriptRequests += 1;
        if (mode !== "hung_first_request_only" || scriptRequests === 1) return;
        response.writeHead(200, { "content-type": "application/javascript" });
        response.end("");
        return;
      }
      if (path === "/hang") return; // Nunca responde: la petición queda abierta hasta cerrar el fixture.
      if (path === "/late") {
        setTimeout(() => {
          response.writeHead(200, { "content-type": "text/plain", "access-control-allow-origin": "*" });
          response.end("late");
        }, LATE_RESPONSE_MS);
        return;
      }
      if (path === "/collect") {
        response.writeHead(200, { "content-type": "text/plain", "access-control-allow-origin": "*" });
        response.end("ok");
        return;
      }
      if (path === "/") {
        response.writeHead(mode === "server_error" ? 500 : 200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_public_session=${SECRET_COOKIE}; Path=/; Secure; HttpOnly; SameSite=Lax`,
        });
        response.end(portadaHtml(mode));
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
  function coordinatorExchange(proxyUrl: string, trace: Trace, timing: Timing = {}): PublicAuditV2BrowserCoordinatorExchange {
    return async (line, _signal, onProgressLine) => {
      // Una entrada de rendimiento es una ejecución aparte: se registra aparte y usa el colector real con Chromium.
      if ((JSON.parse(line) as { performance?: true }).performance === true) {
        trace.performanceInputLine = line;
        let performanceLine = "";
        const exitCode = await runPublicAuditV2BrowserExecutor({
          measurePerformance: (options) => runPublicAuditV2PerformanceRun({ ...options, launcher: testLauncher }),
          readInput: async () => line,
          writeLine: (written) => {
            performanceLine = written;
          },
          proxyUrl,
          observe: async () => {
            throw new Error("observation_not_requested_in_performance_run");
          },
        });
        trace.performanceOutputLine = performanceLine;
        if (exitCode !== PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success) throw new Error("performance_run_failed");
        return performanceLine;
      }
      trace.inputLine = line;
      let outputLine = "";
      trace.exitCode = await runPublicAuditV2BrowserExecutor({
        measurePerformance: async () => {
          throw new Error("performance_not_requested_in_this_flow");
        },
        readInput: async () => line,
        writeLine: (written) => {
          outputLine = written;
        },
        // Como el coordinador real, las líneas de progreso llegan al destino sin el salto de línea final (E-2).
        writeProgressLine: (progressLine) => onProgressLine?.(progressLine.trimEnd()),
        createAfterObserve: () => createPublicAuditV2RejectAfterObserve(),
        proxyUrl,
        observe: (options) => observePublicAuditV2BeforeChoice({
          ...options, signal: new AbortController().signal, launcher: testLauncher, quietWindowMs: QUIET_WINDOW_MS, ...timing,
        }),
      });
      trace.outputLine = outputLine;
      return outputLine;
    };
  }

  function buildProcessor(
    exchange: PublicAuditV2BrowserCoordinatorExchange,
    flags: { performance?: boolean; afterReject?: boolean; consentStage?: boolean } = {},
    sink?: (event: { stage: string; code: string }) => void,
  ) {
    const onProgress = vi.fn(sink);
    const processor = createPublicAuditV2BrowserProcessorFromCoordinator({
      runner: { execute: vi.fn(networkRunner(GOOD_NETWORK)) } as never,
      coordinator: { socketPath: "/run/ds/coordinator.sock", expectedSocketUid: 1101, expectedSocketGid: 1101 },
      catalog: CATALOG,
      onProgress,
      exchange,
      ...flags,
    });
    return { processor, onProgress };
  }

  /** Recorre todo el camino para un modo de fixture y devuelve las etapas registradas y el resultado final. */
  async function runCase(mode: FixtureMode, timing: Timing = {}) {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture(mode);
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const { processor, onProgress } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace, timing));
    const result = await processor.execute(CLAIM, new AbortController().signal);
    return { trace, result, onProgress };
  }

  it("sin la medición del aviso, la instalación previa a elegir no se acredita: queda no concluyente (dictámenes 43 a 45)", { timeout: 120_000 }, async () => {
    const { result } = await runCase("complete");
    if (result.outcome !== "incomplete") throw new Error("expected incomplete");
    const findings = (result.report as { findings: Array<{ classification: string }> }).findings;
    expect(findings.filter(({ classification }) => classification === "legal")).toEqual([]);
  });

  it("runs the whole path on Chromium through the proxy and checks every stage, ending in the published facts", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture("complete");
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    // Con la etapa de consentimiento y la sonda del aviso encendidas, el aviso se mide («ausente») y la instalación previa se acredita.
    vi.stubEnv("DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED", "true");
    const { processor, onProgress } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace), { consentStage: true });

    const result = await processor.execute(CLAIM, new AbortController().signal);
    vi.unstubAllEnvs();

    withStages(trace, result, () => {
      // 1. Entrada: una línea, cuatro claves, validada por el contrato; ninguna proxyUrl viaja desde el worker.
      if (trace.inputLine === undefined) throw new Error("stage input was not reached");
      expect(trace.inputLine.endsWith("\n")).toBe(true);
      expect(Object.keys(JSON.parse(trace.inputLine) as object).sort()).toEqual(["budget", "consentStage", "jobId", "protocolVersion", "requestId", "targetUrl"]);
      expect(parsePublicAuditV2BrowserRunInputText(trace.inputLine).targetUrl).toBe(CLAIM.targetUrl);

      // 2. Observación: Chromium salió por el proxy; la carga es completa y no queda ninguna petición abierta.
      expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      expect(trace.proxiedHosts).toEqual(expect.arrayContaining([FIXTURE_HOST, TRACKER_HOST]));

      // 3. Salida: una línea validada frente a la petición, dentro del tope.
      if (trace.outputLine === undefined) throw new Error("stage output was not reached");
      expect(Buffer.byteLength(trace.outputLine, "utf8")).toBeLessThanOrEqual(PUBLIC_AUDIT_V2_BROWSER_RUN_OUTPUT_MAX_BYTES);
      const output = parsePublicAuditV2BrowserRunOutputText(trace.outputLine, { requestId: requestIdOf(trace.inputLine), targetUrl: CLAIM.targetUrl });
      const observation: PublicAuditV2BrowserObservation = output.observation;
      expect(observation).toMatchObject({ status: "observed", failureCode: null, requestedHostname: FIXTURE_HOST, pageLoad: "complete", pendingRequestCount: 0 });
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
      { stage: "target_resolution", code: "started" },
      { stage: "target_resolution", code: "completed" },
      { stage: "navigation", code: "started" },
      { stage: "navigation", code: "completed" },
      { stage: "deterministic_checks", code: "started" },
      { stage: "deterministic_checks", code: "completed" },
      { stage: "capture", code: "started" },
      { stage: "capture", code: "completed" },
      { stage: "consent", code: "started" },
      { stage: "consent", code: "partial" },
      { stage: "luna_analysis", code: "unavailable" },
      { stage: "assembly", code: "started" },
      { stage: "assembly", code: "completed" },
      ]);
      // 6. El informe publicado es válido frente al parser público V2.
      expectParsedPublishedReport(result);
      const published = publishedText(result);
      for (const secret of [SECRET_COOKIE, SECRET_TRACKER_COOKIE, SECRET_STORAGE, SECRET_QUERY]) {
        expect(published).not.toContain(secret);
      }
    });
  });

  it("publishes the browser phases while the run is still in progress, in order, on the real Chromium path", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture("complete");
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const base = coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace);
    const order: string[] = [];
    const { processor } = buildProcessor(
      async (line, signal, onProgressLine) => {
        const text = await base(line, signal, onProgressLine);
        order.push("exchange:returned");
        return text;
      },
      { afterReject: true },
      (event) => order.push(`${event.stage}:${event.code}`),
    );

    const result = await processor.execute(CLAIM, new AbortController().signal);

    expect(result).toMatchObject({ outcome: "incomplete", analysisId: CLAIM.analysisId });
    // Las fases de captura y consentimiento se publican dentro de la llamada al navegador, no al terminar.
    const returned = order.indexOf("exchange:returned");
    expect(order.slice(0, returned)).toEqual([
      "target_resolution:started", "target_resolution:completed", "navigation:started", "navigation:completed",
      "deterministic_checks:started", "deterministic_checks:completed", "capture:started", "capture:completed", "consent:started",
    ]);
    expect(["consent:partial", "consent:completed"]).toContain(order[returned + 1]);
    expect(order.slice(returned + 2)).toEqual(["luna_analysis:unavailable", "assembly:started", "assembly:completed"]);
  });

  it("with the browser off the network phases keep their order and the browser phases stay unavailable (E-2)", async () => {
    const order: string[] = [];
    const transport = createPublicAuditV2TransportProcessor({
      runner: { execute: vi.fn(networkRunner(GOOD_NETWORK)) } as never,
      onProgress: (event) => order.push(`${event.stage}:${event.code}`),
      now: () => new Date("2026-12-16T10:00:00.000Z"),
      createId: randomUUID,
    });

    await transport.execute(CLAIM, new AbortController().signal);

    expect(order).toEqual([
      "target_resolution:started", "target_resolution:completed", "navigation:started", "navigation:completed",
      "deterministic_checks:started", "deterministic_checks:completed",
      "capture:unavailable", "consent:unavailable", "luna_analysis:unavailable", "assembly:started", "assembly:completed",
    ]);
  });

  it("publishes the closed capture cause and keeps the closed navigation cause internal when the proxy cannot be reached", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const closedPort = await unusedPort();
    const { processor, onProgress } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${closedPort}`, trace));

    const result = await processor.execute(CLAIM, new AbortController().signal);

    withStages(trace, result, () => {
      expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      expect(trace.proxiedHosts).toEqual([]);
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      // Chromium no alcanza el proxy: el código de fallo y la causa interna de navegación viajan al diagnóstico interno.
      expect(result.browserDiagnostic).toEqual({ codes: ["navigation_failed", "navigation_proxy_failed"] });
      expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
      // La causa pública no cambia: capture_protocol_failed, sin los códigos internos en el informe.
      expect(timelineCause(result)).toBe("capture_protocol_failed");
      const published = publishedText(result);
      expect(published).not.toContain("navigation_failed");
      expect(published).not.toContain("navigation_proxy_failed");
      expect(published).not.toContain("ERR_");
      expect(published).not.toContain(`127.0.0.1:${closedPort}`);
    });
  });

  it("keeps the coordinator response contract and reports the closed issue when the output is tampered", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture("complete");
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

    withStages(trace, result, () => {
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result).toMatchObject({ browserDiagnostic: { codes: ["coordinator_response_invalid", "output_hostname_mismatch"] } });
      expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
      expect(timelineCause(result)).toBe("capture_observation_incomplete");
      expect(publishedText(result)).not.toContain("output_hostname_mismatch");
      expect(publishedText(result)).not.toContain("otro.example.net");
    });
  });

  it("reports coordinator_unreachable without any browser run when the transport is down", async () => {
    const down: PublicAuditV2BrowserCoordinatorExchange = async () => {
      throw new Error("coordinator_unavailable");
    };
    const { processor, onProgress } = buildProcessor(down);

    const result = await processor.execute(CLAIM, new AbortController().signal);

    withStages({ proxiedHosts: [] }, result, () => {
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      expect(result).toMatchObject({ browserDiagnostic: { codes: ["coordinator_unreachable"] } });
      expect(timelineCause(result)).toBe("capture_observation_incomplete");
      expect(onProgress).toHaveBeenCalledWith({ stage: "capture", code: "failed" });
      expect(publishedText(result)).not.toContain("coordinator_unreachable");
    });
  });

  it("completes the load with the network at rest: pageLoad complete, no open requests, valid published report", { timeout: 120_000 }, async () => {
    const { trace, result } = await runCase("complete");

    withStages(trace, result, () => {
      const observation = observationOf(trace);
      expect(observation).toMatchObject({ status: "observed", pageLoad: "complete", pendingRequestCount: 0 });
      expect(result.outcome).toBe("incomplete");
      expectParsedPublishedReport(result);
    });
  });

  it("keeps a third-party request that hangs after load as pending: observed, incomplete, same published contract", { timeout: 120_000 }, async () => {
    const { trace, result } = await runCase("hanging_third_party", { timeoutMs: SHORT_TIMEOUT_MS, quietMaxWaitMs: QUIET_MAX_WAIT_MS });

    withStages(trace, result, () => {
      const observation = observationOf(trace);
      expect(observation).toMatchObject({ status: "observed", failureCode: null, pageLoad: "incomplete" });
      expect(observation.pendingRequestCount).toBeGreaterThan(0);
      expect(observation.thirdPartyRequests).toEqual(expect.arrayContaining([
        expect.objectContaining({ hostname: TRACKER_HOST, outcome: "pending" }),
      ]));
      // El diagnóstico interno no añade causa: una carga incompleta observada no cambia el informe publicado.
      expect(result).not.toHaveProperty("browserDiagnostic");
      expectParsedPublishedReport(result);
      expect(publishedText(result)).not.toContain(SECRET_QUERY);
    });
  });

  it("marks a 500 home page as incomplete while the published report stays valid", { timeout: 120_000 }, async () => {
    const { trace, result } = await runCase("server_error");

    withStages(trace, result, () => {
      const observation = observationOf(trace);
      expect(observation).toMatchObject({ status: "observed", failureCode: null, pageLoad: "incomplete", pendingRequestCount: 0 });
      expect(result).not.toHaveProperty("browserDiagnostic");
      expectParsedPublishedReport(result);
    });
  });

  it("keeps the page complete when a late request restarts the quiet window and closes before the deadline", { timeout: 120_000 }, async () => {
    const { trace, result } = await runCase("late_request");

    withStages(trace, result, () => {
      const observation = observationOf(trace);
      expect(observation).toMatchObject({ status: "observed", pageLoad: "complete", pendingRequestCount: 0 });
      expect(observation.thirdPartyRequests).toEqual(expect.arrayContaining([
        expect.objectContaining({ hostname: TRACKER_HOST, outcome: "completed", statusCode: 200 }),
      ]));
      expectParsedPublishedReport(result);
    });
  });

  it("does not count a request blocked by the request gate as open, so the page still completes", { timeout: 120_000 }, async () => {
    const { trace, result } = await runCase("blocked_post");

    withStages(trace, result, () => {
      const observation = observationOf(trace);
      expect(observation).toMatchObject({ status: "observed", pageLoad: "complete", pendingRequestCount: 0 });
      expect(observation.thirdPartyRequests).not.toEqual(expect.arrayContaining([
        expect.objectContaining({ outcome: "pending" }),
      ]));
      // Una petición bloqueada por la puerta nunca es un hecho: cuenta como descartada, no como abierta ni observada.
      expect(observation.discardedEntries).toBeGreaterThan(0);
      expectParsedPublishedReport(result);
    });
  });

  /**
   * Banco local de `public-audit-v2-third-party-hung.md` (§5.1 y §5.2): Chromium, ejecutor, cliente del coordinador,
   * procesador (con las dos cargas de consentimiento y el paso de rechazo), agregado, contrato del worker y parser de core.
   * Sustituto añadido: la lectura de la política de cookies responde «no encontrada» (la real resuelve DNS público).
   */
  async function runHungCase(mode: HungMode) {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture(mode);
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    vi.stubEnv("DS_PUBLIC_AUDIT_V2_CONSENT_NOTICE_ENABLED", "true");
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace, {
        timeoutMs: SHORT_TIMEOUT_MS, quietMaxWaitMs: QUIET_MAX_WAIT_MS, hungThirdPartyAfterMs: HUNG_AFTER_MS,
      }),
    });
    const processor = createPublicAuditV2BrowserProcessor({
      runner: { execute: vi.fn(networkRunner(GOOD_NETWORK)) } as never, catalog: CATALOG, onProgress: vi.fn(),
      afterReject: true, cookieless: true, consentStage: true,
      observeBeforeChoice: (url, signal, options) => client.observe(url, signal, options),
      readCookiePolicy: (async () => ({ status: "not_read", reason: "not_found" })) as never,
    });
    const result = await processor.execute(CLAIM, new AbortController().signal);
    vi.unstubAllEnvs();
    if (result.outcome === "failed") throw new Error(`failed: ${stageReport(trace, result)}`);
    const run = result.run as unknown as PublicAuditRunV2;
    const published = parsePublicAuditPublishedReportV2(result.report, {
      run, causalRuleRefs: CAUSAL.causalRuleRefs, validateCausalGroup: CAUSAL.validateCausalGroup,
    });
    expect(parseProcessorResult(result, { ...CLAIM, jobId: CLAIM.analysisId } as never)).not.toBeNull();
    const report = published as unknown as {
      status: string; consentStage: { status: string; motive: string; unresponsiveThirdParties?: string[] };
      consentNotice: { visible: string }; score: { appliedCap: unknown; controls: Array<{ controlId: string; status: string }> };
    };
    const statusOf = (id: string) => report.score.controls.find(({ controlId }) => controlId === id)?.status;
    return { report, statusOf, outcome: result.outcome };
  }

  it.each(["hung_consent_manager", "hung_advertising"] as const)(
    "%s: el informe termina y nombra al tercero, sin tope ni superados por ausencia",
    { timeout: 240_000 },
    async (mode) => {
      const { report, statusOf, outcome } = await runHungCase(mode);

      expect(outcome).toBe("ready_for_persistence");
      expect(report.status).toBe("complete");
      expect(report.consentStage).toEqual({
        status: "indeterminate", motive: "third_party_unresponsive", unresponsiveThirdParties: [HUNG_SCRIPT_HOSTS[mode]],
      });
      expect(report.consentNotice.visible).toBe("undetermined");
      expect(report.score.appliedCap).toBeNull();
      for (const id of ["P1", "P2", "P3", "P4", "L1", "L2", "L3"]) expect(statusOf(id), id).not.toBe("passed");
    },
  );

  it("el tercero que responde al reintento deja una carga normal", { timeout: 240_000 }, async () => {
    const { report, statusOf } = await runHungCase("hung_first_request_only");

    expect(report.status).toBe("complete");
    expect(report.consentStage.motive).not.toBe("third_party_unresponsive");
    expect(report.consentNotice.visible).toBe("no");
    expect(statusOf("L3")).toBe("failed");
  });

  it("si lo que cuelga es del propio sitio, sigue siendo carga incompleta y no se nombra a nadie", { timeout: 240_000 }, async () => {
    const { report, outcome } = await runHungCase("hung_own_site");

    expect(outcome).toBe("incomplete");
    expect(report.status).toBe("incomplete");
    // Sin evento `load`, la captura del documento queda además truncada por plazo, y ese motivo tiene precedencia (D3).
    expect(report.consentStage).toEqual({ status: "indeterminate", motive: "observation_truncated" });
  });

  it("with the performance flag on, the same path ends with two performance rows and their evidence in the published report", { timeout: 240_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture("complete");
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const { processor } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace), { performance: true });

    const result = await processor.execute(CLAIM, new AbortController().signal);

    withStages(trace, result, () => {
      // La etapa de rendimiento es una ejecución aparte: la observación de consentimiento sigue su camino de siempre.
      expect(trace.performanceInputLine).toBeDefined();
      expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      if (trace.performanceOutputLine === undefined) throw new Error("performance stage output was not reached");
      const rows = (JSON.parse(trace.performanceOutputLine) as { performanceMeasurements: Array<Record<string, unknown>> }).performanceMeasurements;
      expect(rows.map(({ profile, throttling, scoringVersion }) => ({ profile, throttling, scoringVersion }))).toEqual([
        { profile: "mobile", throttling: "mobile_slow_4g_cpu4x", scoringVersion: "scan-performance-v1" },
        { profile: "desktop", throttling: "none", scoringVersion: "scan-performance-v1" },
      ]);
      expect(rows.map(({ status }) => status)).toEqual(["measured", "measured"]);
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      const report = result.report as { performanceMeasurements: unknown; evidence: Array<{ type: string; evidenceRef: string }> };
      expect(report.performanceMeasurements).toEqual(rows);
      const performanceEvidence = report.evidence.filter(({ type }) => type === "performance_measurement");
      expect(performanceEvidence.map(({ evidenceRef }) => evidenceRef)).toEqual(rows.map(({ evidenceRef }) => evidenceRef));
      expectParsedPublishedReport(result);
      const published = publishedText(result);
      for (const secret of [SECRET_COOKIE, SECRET_TRACKER_COOKIE, SECRET_STORAGE, SECRET_QUERY]) {
        expect(published).not.toContain(secret);
      }
    });
  });

  it("with the performance flag off, no performance run is requested and the published report has no performance field", { timeout: 120_000 }, async () => {
    const trace: Trace = { proxiedHosts: [] };
    const fixturePort = await startFixture("complete");
    const proxyPort = await startTunnelProxy(fixturePort, trace);
    const { processor } = buildProcessor(coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace));

    const result = await processor.execute(CLAIM, new AbortController().signal);

    withStages(trace, result, () => {
      expect(trace.performanceInputLine).toBeUndefined();
      expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      if (result.outcome !== "incomplete") throw new Error("expected incomplete");
      const report = result.report as Record<string, unknown> & { evidence: Array<{ type: string }> };
      expect(Object.hasOwn(report, "performanceMeasurements")).toBe(false);
      expect(report.evidence.some(({ type }) => type === "performance_measurement")).toBe(false);
      expectParsedPublishedReport(result);
    });
  });
});

/** Observación de la etapa de salida del recorrido, o un error que indica que la etapa no se alcanzó. */
function observationOf(trace: Trace): PublicAuditV2BrowserObservation {
  if (trace.inputLine === undefined || trace.outputLine === undefined) throw new Error("stage output was not reached");
  return parsePublicAuditV2BrowserRunOutputText(trace.outputLine, {
    requestId: requestIdOf(trace.inputLine), targetUrl: CLAIM.targetUrl,
  }).observation;
}

/** Portada de fixture: el píxel de terceros siempre; cada modo añade solo la conducta de su caso. */
function portadaHtml(mode: FixtureMode): string {
  const behaviour: Record<Exclude<FixtureMode, HungMode>, string> = {
    complete: "",
    server_error: "",
    hanging_third_party: `window.addEventListener("load", () => { void fetch("${TRACKER_URL}/hang?uid=${SECRET_QUERY}"); });`,
    late_request: `window.addEventListener("load", () => { setTimeout(() => { void fetch("${TRACKER_URL}/late"); }, ${LATE_REQUEST_DELAY_MS}); });`,
    blocked_post: `window.addEventListener("load", () => { void fetch("${TRACKER_URL}/collect", { method: "POST", mode: "no-cors", body: "x" }).catch(() => undefined); });`,
  };
  const hungScript = mode in HUNG_SCRIPT_HOSTS ? `<script async src="https://${HUNG_SCRIPT_HOSTS[mode as HungMode]}/tag.js"></script>` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>localStorage.setItem("ds_public_key", "${SECRET_STORAGE}"); sessionStorage.setItem("ds_session_key", "${SECRET_STORAGE}");${behaviour[mode as keyof typeof behaviour] ?? ""}</script>${hungScript}
<img alt="" src="${TRACKER_URL}/pixel.gif?uid=${SECRET_QUERY}"></main></body></html>`;
}

/** Valida el informe publicado con el parser público V2 y comprueba que sus claves de nivel superior son las del contrato. */
function expectParsedPublishedReport(result: PublicAuditProcessorResultV2): void {
  if (result.outcome !== "incomplete") throw new Error("expected incomplete");
  const report = parsePublicAuditPublishedReportV2(result.report, {
    run: result.run as unknown as PublicAuditRunV2,
    causalRuleRefs: CAUSAL.causalRuleRefs,
    validateCausalGroup: CAUSAL.validateCausalGroup,
  });
  expect(Object.keys(report).sort()).toEqual(expect.arrayContaining(PUBLISHED_REPORT_KEYS));
}

/**
 * Estado de todas las etapas del recorrido. Se añade a cualquier fallo del caso para ver de un vistazo en qué etapa
 * se rompió el camino (regla 23 de AGENTS.md). Nunca incluye cookies, almacenamiento ni cuerpos de respuesta.
 */
function stageReport(trace: Trace, result: PublicAuditProcessorResultV2 | undefined): string {
  return JSON.stringify({
    entrada: trace.inputLine === undefined ? "no_alcanzada" : "enviada",
    ejecutor: trace.exitCode ?? "no_alcanzado",
    salida: trace.outputLine === undefined ? "no_alcanzada" : summarizeOutput(trace.outputLine),
    destinosProxy: trace.proxiedHosts,
    resultado: result === undefined ? "no_alcanzado" : summarizeResult(result),
  });
}

function summarizeOutput(line: string): unknown {
  const parsed = JSON.parse(line) as { observation?: PublicAuditV2BrowserObservation; protocolVersion?: number };
  const observation = parsed.observation;
  if (observation === undefined) return { linea: "fallo_de_ejecucion" };
  return {
    status: observation.status,
    failureCode: observation.failureCode,
    navigationCauseCode: observation.navigationCauseCode ?? null,
    pageLoad: observation.pageLoad,
    pendingRequestCount: observation.pendingRequestCount,
    terceros: observation.thirdPartyRequests.map(({ hostname, outcome }) => ({ hostname, outcome })),
  };
}

function summarizeResult(result: PublicAuditProcessorResultV2): unknown {
  return {
    outcome: result.outcome,
    browserDiagnostic: result.outcome === "incomplete" ? result.browserDiagnostic ?? null : null,
    causaCaptura: timelineCause(result) ?? null,
  };
}

/** Ejecuta las aserciones del caso y, si fallan, añade el estado de todas las etapas al mensaje. */
function withStages(trace: Trace, result: PublicAuditProcessorResultV2 | undefined, assertions: () => void): void {
  try {
    assertions();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\nEstado de las etapas: ${stageReport(trace, result)}`, { cause: error });
  }
}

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
    // Las peticiones colgadas (fixture /hang) mantienen sockets abiertos: se cierran antes de esperar al servidor.
    server.closeAllConnections();
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
