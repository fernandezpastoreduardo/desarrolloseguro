import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, request as nodeRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { evaluatePublicAuditHttpsMissingFindingV2 } from "@desarrolloseguro/core";
import { requestPinnedHttpUpgrade, type HttpRequestFactory } from "./pinned-http-upgrade.js";
import { buildTransportHttpHomepageFactV2 } from "./public-audit-transport-http-homepage-fact-v2.js";
import type { PublicAuditDeterministicBaselineV1 } from "./public-audit-deterministic-baseline-v1.js";

/**
 * Prueba con socket real: un servidor HTTP de loopback responde 200 por HTTP. La sonda existente (DS-HTTP-01) se
 * ejecuta sin cambios; la única sustitución es el destino de la conexión (loopback en el puerto efímero del
 * servidor de prueba, en lugar del puerto 80). No se contacta con ningún servicio externo.
 */
let server: Server;
let port: number;
let receivedRequests = 0;

beforeAll(async () => {
  server = createServer((_request, response) => {
    receivedRequests += 1;
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end("<!doctype html><title>prueba</title>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

/** Redirige la conexión de la sonda al servidor de prueba de loopback; el resto de opciones no cambia. */
const loopbackRequestFactory: HttpRequestFactory = (options, callback) =>
  nodeRequest({ ...options, port }, callback);

/** Resuelve cualquier nombre a loopback para que la sonda no consulte DNS externo. */
const loopbackLookupFactory = () =>
  ((_hostname: string, options: { all?: boolean } | undefined, callback: (...args: unknown[]) => void) =>
    options?.all === true
      ? callback(null, [{ address: "127.0.0.1", family: 4 }])
      : callback(null, "127.0.0.1", 4)) as never;

describe("transport_http_homepage over a real local socket", () => {
  it("measures a 200 over http with the existing probe and produces the plain-http fact", async () => {
    const before = receivedRequests;
    const result = await requestPinnedHttpUpgrade(
      {
        hostname: "example.org",
        path: "/",
        method: "GET",
        allowedPaths: ["/"],
        allowCustomPaths: true,
        signal: new AbortController().signal,
      },
      {
        requestFactory: loopbackRequestFactory,
        lookupFactory: loopbackLookupFactory,
      },
    );

    expect(receivedRequests).toBe(before + 1);
    expect(result).toMatchObject({ statusCode: 200, finalScheme: "http", redirectedToHttps: false });

    const baseline = {
      policyVersion: "public-audit-deterministic-baseline-v1",
      hostname: "example.org",
      observations: [
        {
          controlId: "DS-HTTP-01",
          status: "observed",
          evidence: {
            statusCode: result.statusCode,
            finalScheme: result.finalScheme,
            redirectedToHttps: result.redirectedToHttps,
          },
        },
      ],
    } as unknown as PublicAuditDeterministicBaselineV1;

    const facts = buildTransportHttpHomepageFactV2({
      baseline,
      evidenceRef: "5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      observedAt: "2026-12-23T10:00:05.000Z",
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]).toMatchObject({ kind: "transport_http_homepage", scheme: "http", statusCode: 200 });

    expect(
      evaluatePublicAuditHttpsMissingFindingV2(facts, "6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"),
    ).toMatchObject({
      findingCode: "https_redirect_missing",
      severity: "grave",
      status: "accredited",
      classification: "technical",
    });
  });
});
