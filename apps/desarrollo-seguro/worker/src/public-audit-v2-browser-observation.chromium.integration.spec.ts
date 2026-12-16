import { existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { observePublicAuditV2BeforeChoice, type BrowserLauncher } from "./public-audit-v2-browser-observation.js";

/*
 * Chromium real contra un servidor loopback. El hostname de la portada y el de un recurso de terceros
 * se resuelven a 127.0.0.1 mediante --host-resolver-rules, sin alias de red en macOS.
 * Limitación: el recurso de terceros se sirve desde el mismo proceso; solo se verifica metadatos, no tráfico real.
 */
const FIXTURE_HOST = "scan-fixture.example.net";
const TRACKER_HOST = "tracker.example.org";
const SECRET_COOKIE = "ds-secret-cookie-value-7f3a";
const SECRET_STORAGE = "ds-secret-storage-value-91bc";
const SECRET_QUERY = "ds-secret-query-value-55";
const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("public audit V2 browser observation Chromium integration", () => {
  let server: Server | undefined;

  afterEach(async () => {
    if (server) await closeServer(server);
    server = undefined;
  });

  it("observes cookies, storage keys and third-party requests without leaking values", { timeout: 60_000 }, async () => {
    server = createServer((request, response) => {
      if (request.url?.startsWith("/pixel.gif")) {
        response.writeHead(200, { "content-type": "image/gif" });
        response.end(Buffer.from("GIF89a"));
        return;
      }
      if (request.url === "/") {
        const port = portOf(server);
        response.writeHead(200, {
          "content-type": "text/html; charset=utf-8",
          "set-cookie": `ds_public_session=${SECRET_COOKIE}; Path=/; HttpOnly; SameSite=Lax`,
        });
        response.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Fixture</title></head><body><main><h1>Portada de prueba</h1>
<script>localStorage.setItem("ds_public_key", "${SECRET_STORAGE}"); sessionStorage.setItem("ds_session_key", "${SECRET_STORAGE}");</script>
<img alt="" src="http://${TRACKER_HOST}:${port}/pixel.gif?uid=${SECRET_QUERY}"></main></body></html>`);
        return;
      }
      response.writeHead(404);
      response.end();
    });
    await listen(server);
    const port = portOf(server);
    const launcher: BrowserLauncher = (options) =>
      chromium.launch({
        ...options,
        args: [
          ...options.args,
          `--host-resolver-rules=MAP ${FIXTURE_HOST} 127.0.0.1:${port}, MAP ${TRACKER_HOST} 127.0.0.1:${port}`,
        ],
      });

    const result = await observePublicAuditV2BeforeChoice({
      targetUrl: `http://${FIXTURE_HOST}:${port}/`,
      signal: new AbortController().signal,
      launcher,
      settleMs: 200,
      timeoutMs: 30_000,
    });

    expect(result.status).toBe("observed");
    expect(result.failureCode).toBeNull();
    expect(result.requestedHostname).toBe(FIXTURE_HOST);
    expect(result.cookies).toEqual([
      { name: "ds_public_session", domain: FIXTURE_HOST, secure: false, httpOnly: true, sameSite: "lax", session: true, setBy: "unknown" },
    ]);
    expect(result.webStorage).toEqual(expect.arrayContaining([
      { storageKind: "local_storage", keyName: "ds_public_key", hostname: FIXTURE_HOST },
      { storageKind: "session_storage", keyName: "ds_session_key", hostname: FIXTURE_HOST },
    ]));
    expect(result.thirdPartyRequests).toEqual([
      { hostname: TRACKER_HOST, resourceType: "image", statusCode: 200, outcome: "completed", hasIdentifierParam: true },
    ]);
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain(SECRET_COOKIE);
    expect(serialized).not.toContain(SECRET_STORAGE);
    expect(serialized).not.toContain(SECRET_QUERY);
    expect(serialized).not.toContain("pixel.gif");
  });
});

function portOf(server: Server | undefined): number {
  const address = server?.address();
  if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
  return (address as AddressInfo).port;
}

function listen(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
