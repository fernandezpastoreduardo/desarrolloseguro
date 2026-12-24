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
import { createPublicAuditV2BrowserProcessor } from "./public-audit-v2-browser-processor.js";
import { createPublicAuditV2BrowserCoordinatorClient } from "./public-audit-v2-browser-coordinator-client.js";
import {
  PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES,
  runPublicAuditV2BrowserExecutor,
} from "./public-audit-v2-browser-executor-entrypoint.js";
import type { PublicAuditV2BrowserCoordinatorExchange } from "./public-audit-v2-browser-coordinator-exchange.js";
import { createPublicAuditV2RejectAfterObserve } from "./public-audit-v2-consent-reject-step.js";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";
import { createPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";
import { createPrivacyTrackerSeed } from "./privacy-tracker-seed.js";
import { networkRunner } from "./public-audit-v2-network-runner-fixtures.js";
import type { PublicAuditProcessorClaimV2, PublicAuditProcessorResultV2 } from "./public-audit-worker-loop-v2.js";

/*
 * CAP2 — procesador V2 completo con Chromium real y sitios locales (HTTPS loopback, proxy de salida loopback).
 * Recorrido: observación con Chromium -> ejecutor (entrada/salida validadas) -> cliente del coordinador -> procesador
 * -> agregado -> informe. La línea base de red se simula con checks válidos (este entorno no resuelve DNS).
 * Cada caso es un sitio distinto. No se usa red externa ni se guarda ningún secreto.
 */

const CLAIM: PublicAuditProcessorClaimV2 = {
  jobId: "123e4567-e89b-42d3-a456-426614174011", hostname: "scan-fixture.example.net", profileVersion: "public-audit-v1",
  targetUrl: "https://scan-fixture.example.net/", leaseToken: "123e4567-e89b-42d3-a456-426614174012",
  analysisId: "123e4567-e89b-42d3-a456-426614174013",
};
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "stats.example.net";
const QUIET_WINDOW_MS = 200;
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

/**
 * Sitios de prueba. Solo cambia la portada:
 * - banner_reject: banner normal con «Aceptar todo» y «Rechazar todo», ambos visibles.
 * - two_mechanisms_hidden: el mismo banner más un segundo control «Rechazar» fuera de pantalla (oculto).
 * - no_reject: banner sin ningún control de rechazo («Aceptar todo» y «Configurar»).
 * - no_banner: página sin banner ni terceros.
 */
export const SITE_MODES = ["banner_reject", "two_mechanisms_hidden", "no_reject", "no_banner"] as const;
export type SiteMode = (typeof SITE_MODES)[number];

const BANNER = `<style>button{min-height:32px;min-width:120px;padding:8px 16px}</style>
<div id="cookie-banner" role="dialog" aria-label="Cookies" class="cookie-consent">
<p>Usamos cookies para medir la web.</p>
<button type="button" id="btn-accept">Aceptar todo</button>
<button type="button" id="btn-reject">Rechazar todo</button>
</div>
<img alt="" src="https://${TRACKER_HOST}/pixel.gif?uid=ds-site-query">
<script>
document.getElementById("btn-accept").addEventListener("click", () => document.getElementById("cookie-banner").remove());
document.getElementById("btn-reject").addEventListener("click", () => {
  document.getElementById("cookie-banner").remove();
  document.cookie = "ds_after_reject=1; Path=/";
  const beacon = new Image();
  beacon.src = "https://${TRACKER_HOST}/beacon.gif?uid=ds-after-query";
});
</script>`;

const HIDDEN_REJECT = `<div id="cookie-hidden" class="cookie-consent" style="position:fixed;left:-10000px;top:0">
<button type="button" id="btn-reject-hidden">Rechazar</button>
</div>`;

function siteHtml(mode: SiteMode): string {
  const body = mode === "banner_reject" ? BANNER
    : mode === "two_mechanisms_hidden" ? BANNER + HIDDEN_REJECT
    : mode === "no_reject" ? `<div id="cookie-banner" role="dialog" aria-label="Cookies" class="cookie-consent">
<p>Usamos cookies para medir la web.</p>
<button type="button" id="btn-accept">Aceptar todo</button>
<button type="button" id="btn-configure">Configurar</button>
</div>
<img alt="" src="https://${TRACKER_HOST}/pixel.gif?uid=ds-site-query">`
    : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Sitio de prueba</title></head>` +
    `<body><main><h1>Portada de prueba</h1><p>Contenido sintético.</p>${body}</main></body></html>`;
}

type Trace = { exitCode?: number; proxiedHosts: string[]; afterRejectStatus?: string | null };

describe.skipIf(!chromiumAvailable || !opensslAvailable)("CAP2 public audit V2 processor on Chromium with local sites", () => {
  let certificateDirectory: string;
  let certificate: { key: Buffer; cert: Buffer };
  const servers: Array<Server | HttpsServer> = [];

  beforeAll(() => {
    certificateDirectory = mkdtempSync(join(tmpdir(), "ds-cap2-"));
    const keyPath = join(certificateDirectory, "key.pem");
    const certPath = join(certificateDirectory, "cert.pem");
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", keyPath, "-out", certPath, "-days", "2",
      "-subj", `/CN=${FIXTURE_HOST}`, "-addext", `subjectAltName=DNS:${FIXTURE_HOST},DNS:${TRACKER_HOST}`,
    ], { stdio: "ignore" });
    certificate = { key: readFileSync(keyPath), cert: readFileSync(certPath) };
  });

  afterEach(async () => {
    for (const server of servers.splice(0)) await closeServer(server);
  });

  afterAll(() => {
    rmSync(certificateDirectory, { recursive: true, force: true });
  });

  async function startSite(mode: SiteMode): Promise<number> {
    const site = createHttpsServer(certificate, (request, response) => {
      const path = new URL(request.url ?? "/", "https://fixture.invalid").pathname;
      if (path === "/pixel.gif" || path === "/beacon.gif") {
        response.writeHead(200, {
          "content-type": "image/gif",
          "set-cookie": path === "/pixel.gif" ? "_sa=ds-tracker-cookie-value; Path=/; Secure; SameSite=None" : "",
        });
        response.end(PIXEL);
        return;
      }
      if (path === "/") {
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": "ds_public_session=ds-session-value; Path=/; Secure; HttpOnly; SameSite=Lax",
        });
        response.end(siteHtml(mode));
        return;
      }
      response.writeHead(404);
      response.end();
    });
    servers.push(site);
    return listen(site);
  }

  /** Proxy de salida loopback: solo CONNECT al puerto 443, reenviado al sitio local. Anota los hosts pedidos. */
  async function startTunnelProxy(sitePort: number, trace: Trace): Promise<number> {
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
      const upstream = createConnection({ host: "127.0.0.1", port: sitePort }, () => {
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

  const testLauncher: BrowserLauncher = (options) => chromium.launch({
    ...options, args: [...options.args, "--ignore-certificate-errors"],
  });

  /** Transporte del coordinador: ejecuta el entrypoint V2 real con la observación real y el paso de rechazo. */
  function coordinatorExchange(proxyUrl: string, trace: Trace): PublicAuditV2BrowserCoordinatorExchange {
    return async (line, _signal, onProgressLine) => {
      let outputLine = "";
      trace.exitCode = await runPublicAuditV2BrowserExecutor({
        measurePerformance: async () => {
          throw new Error("performance_not_requested_in_this_flow");
        },
        readInput: async () => line,
        writeLine: (written) => {
          outputLine = written;
        },
        writeProgressLine: (progressLine) => onProgressLine?.(progressLine.trimEnd()),
        createAfterObserve: () => createPublicAuditV2RejectAfterObserve(undefined, undefined, { locatorV2: true }),
        proxyUrl,
        observe: (options) => observePublicAuditV2BeforeChoice({
          ...options, signal: new AbortController().signal, launcher: testLauncher, quietWindowMs: QUIET_WINDOW_MS,
        }),
      });
      return outputLine;
    };
  }

  /** Recorre el procesador completo para un sitio y devuelve resultado, progreso y trazas. */
  async function runSite(mode: SiteMode) {
    const trace: Trace = { proxiedHosts: [] };
    const sitePort = await startSite(mode);
    const proxyPort = await startTunnelProxy(sitePort, trace);
    const onProgress = vi.fn();
    // Mismo montaje que el procesador de coordinador de producción, con dos sustitutos declarados: la lectura de la
    // política de cookies (sin DNS público en este entorno) y el transporte del coordinador (loopback).
    const client = createPublicAuditV2BrowserCoordinatorClient({
      exchange: coordinatorExchange(`http://127.0.0.1:${proxyPort}`, trace),
    });
    const processor = createPublicAuditV2BrowserProcessor({
      runner: { execute: vi.fn(networkRunner(GOOD_NETWORK)) } as never,
      catalog: CATALOG,
      onProgress,
      observeBeforeChoice: async (targetUrl, signal, options) => {
        const observation = await client.observe(targetUrl, signal, options);
        // Solo la observación de la carga inicial pide afterReject; las cargas de la etapa de consentimiento no.
        if (options?.afterReject === true) trace.afterRejectStatus = observation.afterReject?.status ?? null;
        return observation;
      },
      readCookiePolicy: async () => ({ status: "disabled" }),
      afterReject: true,
      consentStage: true,
      scoreV3: { enabled: true },
    });
    const result = await processor.execute(CLAIM, new AbortController().signal);
    return { result, trace, onProgress };
  }

  /** Resumen seguro para el informe de CAP2: solo estados, códigos y nota; nunca valores de la página. */
  function summarize(mode: SiteMode, result: PublicAuditProcessorResultV2, trace: Trace) {
    const report = (result as { report?: Record<string, unknown> }).report ?? {};
    const coverage = report.coverage as { unobserved?: unknown; essentialObservationStatus?: string } | undefined;
    const captureStage = (result as { stages?: unknown }).stages;
    return {
      mode,
      outcome: result.outcome,
      exitCode: trace.exitCode,
      afterRejectStatus: trace.afterRejectStatus ?? null,
      consentStage: report.consentStage ?? null,
      essentialObservationStatus: coverage?.essentialObservationStatus ?? null,
      unobserved: coverage?.unobserved ?? null,
      scoreV3: report.scoreV3 ?? null,
      failureCause: (result as { failureCause?: unknown }).failureCause ?? null,
      stages: captureStage ?? null,
    };
  }

  for (const mode of SITE_MODES) {
    it(`[${mode}] reports the consent stage, coverage and score from the full processor`, { timeout: 120_000 }, async () => {
      const { result, trace } = await runSite(mode);
      const summary = summarize(mode, result, trace);
      console.log(`CAP2_SUMMARY ${JSON.stringify(summary)}`);
      expect(trace.exitCode).toBe(PUBLIC_AUDIT_V2_EXECUTOR_EXIT_CODES.success);
      if (mode === "banner_reject" || mode === "two_mechanisms_hidden") {
        // Casos que deben puntuar: un banner con rechazo visible, y el mismo banner con un control de rechazo oculto
        // (fuera de pantalla) que no debe contar como segundo mecanismo.
        expect(summary.afterRejectStatus).toBe("applied");
        expect(summary.essentialObservationStatus).toBe("complete");
        expect((summary.scoreV3 as { score: number | null }).score).not.toBeNull();
      }
    });
  }
});

function listen(server: Server | HttpsServer): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
}

function closeServer(server: Server | HttpsServer): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
    if ("closeAllConnections" in server) server.closeAllConnections();
  });
}
