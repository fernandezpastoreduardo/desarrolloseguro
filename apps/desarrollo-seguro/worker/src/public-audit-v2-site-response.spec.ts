import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request as httpsRequest, createServer as createHttpsServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page, Request } from "playwright";
import { describe, expect, it } from "vitest";
import { assemblePublicAuditBaselineAggregateV2 } from "./public-audit-baseline-aggregate-v2.js";
import type { PublicAuditBaselineCaptureInputV2 } from "./public-audit-baseline-capture-bundle-v2.js";
import { requestPinnedHttps } from "./pinned-https-transport.js";
import { createTransportV1NetworkObserver } from "./transport-v1-network-observer.js";
import { navigationCauseOf } from "./public-audit-v2-browser-navigation-cause.js";
import { PageLoadWatch } from "./public-audit-v2-browser-page-load-watch.js";
import { siteResponseLimitationOf } from "./public-audit-v2-site-response-limitation.js";

/** Robustez ante respuestas del sitio (spec public-audit-v2-site-response.md). Solo loopback. */
const HOST = "scan-fixture.example.net";
const T = "2026-12-25T10:00:05.000Z";

function capture(overrides: Partial<PublicAuditBaselineCaptureInputV2> = {}): PublicAuditBaselineCaptureInputV2 {
  return {
    analysisId: "123e4567-e89b-42d3-a456-426614174030", runId: "123e4567-e89b-42d3-a456-426614174031",
    requestId: "123e4567-e89b-42d3-a456-426614174032", requestedHostname: "example.org", observedAt: T,
    dns: { state: "observed", evidence: { aRecordCount: 1, aaaaRecordCount: 0, addressClass: "all_public" } },
    tls: { state: "observed", evidence: { protocol: "TLSv1.3", certificate: "valid", hostnameMatch: "match" } },
    http: { state: "observed", evidence: { statusCode: 200, redirect: null } },
    headers: { state: "observed", evidence: { hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true } },
    ...overrides,
  };
}

const http = (statusCode: number) => ({ state: "observed" as const, evidence: { statusCode, redirect: null } });
const gap = <C extends string>(cause: C) => ({ state: "unavailable" as const, cause });

describe("siteResponseLimitationOf", () => {
  it.each([
    ["403", capture({ http: http(403) }), [], "site_access_denied"],
    ["401", capture({ http: http(401) }), [], "site_access_denied"],
    ["429", capture({ http: http(429) }), [], "target_rate_limit"],
    ["503", capture({ http: http(503) }), [], "site_server_error"],
    ["timeout", capture({ http: gap("capture_timeout"), headers: gap("capture_timeout") }), ["navigation_connection_failed"], "site_response_timeout"],
    ["loop", capture({ http: gap("http_metadata_unavailable"), headers: gap("headers_redirect_limit_exceeded") }), ["navigation_other_error"], "site_redirect_loop"],
    ["pdf", capture(), ["navigation_download"], "site_homepage_not_html"],
    ["expired", capture({ tls: { state: "observed", evidence: { protocol: null, certificate: "expired", hostnameMatch: "unknown" } } }), [], "site_certificate_expired"],
    ["mismatch", capture({ tls: { state: "observed", evidence: { protocol: null, certificate: "valid", hostnameMatch: "mismatch" } } }), [], "site_certificate_invalid"],
    ["sin IPv4", capture({ dns: { state: "observed", evidence: { aRecordCount: 0, aaaaRecordCount: 1, addressClass: "all_public" } } }), ["navigation_proxy_failed"], "site_without_ipv4"],
    ["corte", capture({ http: gap("http_metadata_unavailable"), headers: gap("headers_https_request_failed") }), ["navigation_connection_failed"], "site_connection_interrupted"],
    ["corte solo en el navegador", capture(), ["navigation_connection_failed"], "site_connection_interrupted"],
    ["corte de nuestra red", capture(), ["navigation_failed", "navigation_network_changed"], undefined],
    ["sin red propia y sondas cortadas", capture({ http: gap("http_metadata_unavailable"), headers: gap("headers_connection_failed") }), ["navigation_local_network_down"], undefined],
    ["sin red propia y plazo agotado", capture({ http: gap("capture_timeout"), headers: gap("capture_timeout") }), ["navigation_local_network_down"], undefined],
    ["solo las sondas: no se sabe de quién es el corte", capture({ http: gap("http_metadata_unavailable"), headers: gap("headers_https_request_failed") }), [], undefined],
  ] as const)("%s", (_name, input, causes, expected) => {
    expect(siteResponseLimitationOf(input, causes)).toBe(expected);
  });

  it("una portada observada sin incidencias no añade límite", () => {
    expect(siteResponseLimitationOf(capture(), [])).toBeUndefined();
  });

  it("publica el límite en el informe", () => {
    const { report } = assemblePublicAuditBaselineAggregateV2({
      capture: capture({ http: http(403) }), reportId: randomUUID(), startedAt: "2026-12-25T10:00:00.000Z",
      completedAt: "2026-12-25T10:00:10.000Z", createId: randomUUID,
    });
    expect(report.limitations).toContain("site_access_denied");
  });
});

describe("sondas y navegador", () => {
  it("un PDF (descarga) tiene causa de navegación propia", () => {
    expect(navigationCauseOf(new Error("page.goto: Download is starting"))).toBe("navigation_download");
  });

  it("un documento principal que falla tras la respuesta termina la espera de carga", async () => {
    const page = new EventEmitter();
    const watch = new PageLoadWatch({ budgetMs: 5_000, quietWindowMs: 10, quietMaxWaitMs: 100, signal: new AbortController().signal });
    watch.attach(page as unknown as Page);
    const document = { failure: () => ({ errorText: "net::ERR_CONTENT_LENGTH_MISMATCH" }) } as unknown as Request;
    watch.expectDocument(document);
    page.emit("request", document);
    page.emit("requestfailed", document);
    await expect(watch.waitForLoad()).resolves.toBe("document_failed");
    watch.dispose();
  });

  it.each([
    ["net::ERR_NETWORK_CHANGED", "network_changed"],
    ["net::ERR_CONNECTION_RESET", "connection_reset"],
  ])("conserva la causa cerrada del documento principal cortado por %s", async (errorText, cause) => {
    const page = new EventEmitter();
    const watch = new PageLoadWatch({ budgetMs: 5_000, quietWindowMs: 10, quietMaxWaitMs: 100, signal: new AbortController().signal });
    watch.attach(page as unknown as Page);
    const document = { failure: () => ({ errorText }) } as unknown as Request;
    watch.expectDocument(document);
    page.emit("requestfailed", document);
    await expect(watch.waitForLoad()).resolves.toBe("document_failed");
    expect(watch.documentFailureCause).toBe(cause);
    watch.dispose();
  });

  it("un bucle de redirecciones es límite de redirecciones, no un fallo genérico", async () => {
    const tls = certificate("2");
    await withHttps(tls, (_q, r) => { r.writeHead(302, { location: "/" }); r.end(); }, async (dependencies) => {
      await expect(requestPinnedHttps(
        { hostname: HOST, path: "/", method: "GET", allowedPaths: ["/"], allowCustomPaths: true, signal: new AbortController().signal },
        dependencies,
      )).rejects.toMatchObject({ code: "redirect_limit_exceeded" });
    });
  });

  it("con la sonda de versiones activa se conserva el motivo del certificado caducado", async () => {
    const tls = certificate("-1");
    await withHttps(tls, (_q, r) => { r.end(); }, async ({ ca, lookupFactory, requestFactory }) => {
      const observer = createTransportV1NetworkObserver({
        httpsCa: ca, lookupFactory, httpsRequestFactory: requestFactory,
        probeTlsVersions: true, diagnoseCertificateFailure: true, diagnosticWriter: () => undefined,
      });
      const result = await observer.observeTls(HOST, new AbortController().signal);
      expect(result).toMatchObject({ errorCode: "tls_certificate_invalid", evidence: { certificateFailureReason: "expired" } });
    });
  });
});

function certificate(days: string): { key: string; cert: string } {
  const directory = mkdtempSync(join(tmpdir(), "ds-site-response-"));
  const file = (name: string) => join(directory, name);
  const openssl = (args: string[]) => execFileSync(existsSync("/opt/homebrew/bin/openssl") ? "/opt/homebrew/bin/openssl" : "/usr/bin/openssl", args, { stdio: "ignore" });
  try {
    writeFileSync(file("ext"), `subjectAltName=DNS:${HOST}\nbasicConstraints=critical,CA:FALSE\n`);
    openssl(["req", "-newkey", "rsa:2048", "-nodes", "-subj", `/CN=${HOST}`, "-keyout", file("key"), "-out", file("csr")]);
    const sign = (validity: string[]) => openssl(["x509", "-req", "-in", file("csr"), "-signkey", file("key"), ...validity, "-extfile", file("ext"), "-out", file("crt")]);
    try {
      sign(["-days", days]);
    } catch (error) {
      // OpenSSL 3.4+ (no el LibreSSL ni las versiones previas) rechaza «-days» negativo: se fija una ventana ya caducada.
      if (!days.startsWith("-")) throw error;
      sign(["-not_before", "20200101000000Z", "-not_after", "20200102000000Z"]);
    }
    return { key: readFileSync(file("key"), "utf8"), cert: readFileSync(file("crt"), "utf8") };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Servidor HTTPS en loopback alcanzado por las dependencias inyectables del transporte (sin tocar el egreso real). */
async function withHttps(
  tls: { key: string; cert: string },
  handler: Parameters<typeof createHttpsServer>[1],
  run: (dependencies: { ca: string; lookupFactory: () => never; requestFactory: never }) => Promise<void>,
): Promise<void> {
  const server = createHttpsServer(tls, handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const lookup = (_hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) =>
    options.all ? callback(null, [{ address: "127.0.0.1", family: 4 }]) : callback(null, "127.0.0.1", 4);
  try {
    await run({
      ca: tls.cert,
      lookupFactory: () => lookup as never,
      requestFactory: ((options: object, callback: never) => httpsRequest({ ...options, port }, callback)) as never,
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
