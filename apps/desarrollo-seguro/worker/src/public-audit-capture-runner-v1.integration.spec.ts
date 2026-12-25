import { createServer as createHttpServer } from "node:http";
import { connect as connectSocket } from "node:net";
import { createServer as createHttpsServer } from "node:https";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import {
  handlePublicAuditCaptureLineV1,
  PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
  type PublicAuditCaptureLauncherV1,
} from "./public-audit-capture-runner-v1.js";
import { repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";
import type { PublicAuditCaptureResponseV1 } from "./public-audit-capture-executor-v1.js";

const require = createRequire(import.meta.url);
const { createEphemeralHttpsFixture } = require("../test/fixtures/https-fixture.cjs") as {
  createEphemeralHttpsFixture: () => { certificate: string; privateKey: string };
};
const fixtureHost = "scan-fixture.example.net";
const closers: Array<() => Promise<void>> = [];

afterEach(async () => { await Promise.all(closers.splice(0).map((close) => close())); });

describe("public capture runner with synthetic local proxy", () => {
  it("captures a TLS redirect through Chromium's configured proxy without exposing page content", async () => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      const tls = createEphemeralHttpsFixture();
      const site = createHttpsServer({ key: tls.privateKey, cert: tls.certificate }, (request, response) => {
        if (request.url === "/landing") {
          response.writeHead(200, { "content-type": "text/html" });
          response.end("<html><body>SYNTHETIC_HTML_CANARY</body></html>");
          return;
        }
        response.writeHead(302, { location: "/landing" });
        response.end();
      });
      await listen(site);
      const siteAddress = site.address();
      if (!siteAddress || typeof siteAddress === "string") throw new Error("fixture_listener_invalid");
      const proxy = createHttpServer();
      proxy.on("connect", (request, client, head) => {
        if (request.url !== `${fixtureHost}:443`) {
          client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
          return;
        }
        const upstream = connectSocket(siteAddress.port, "127.0.0.1", () => {
          client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
          if (head.length > 0) upstream.write(head);
          upstream.pipe(client);
          client.pipe(upstream);
        });
        upstream.on("error", () => client.destroy());
      });
      await listen(proxy);
      const proxyAddress = proxy.address();
      if (!proxyAddress || typeof proxyAddress === "string") throw new Error("proxy_listener_invalid");
      closers.push(() => closeServer(proxy), () => closeServer(site));

      let browserOptions: Parameters<PublicAuditCaptureLauncherV1>[0] | undefined;
      const launch: PublicAuditCaptureLauncherV1 = async (options) => {
        browserOptions = options;
        return await chromium.launch({
          ...options,
          proxy: { server: `http://127.0.0.1:${proxyAddress.port}` },
          args: [...options.args, "--ignore-certificate-errors"],
        }) as unknown as Awaited<ReturnType<PublicAuditCaptureLauncherV1>>;
      };
      const output = await handlePublicAuditCaptureLineV1(JSON.stringify({
        protocolVersion: 1,
        requestId: "123e4567-e89b-42d3-a456-426614174000",
        hostname: fixtureHost,
      }), PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, launch, onNetworkFailure);
      const response = JSON.parse(output) as PublicAuditCaptureResponseV1;

      expect(browserOptions?.proxy.server).toBe(PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1);
      expect(response.captureStatus).toBe("complete");
      expect(Buffer.byteLength(output, "utf8")).toBeLessThan(1024 * 1024);
      expect(response.consentUiCapture.status).toBe("complete");
      expect(Buffer.from(response.consentUiCapture.screenshotBase64 ?? "", "base64").subarray(0, 8))
        .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      expect(response.run.status).toBe("incomplete");
      expect(response.run.redirectChain).toEqual([{ fromHostname: fixtureHost, toHostname: fixtureHost, statusCode: 302 }]);
      expect(JSON.stringify(response)).not.toMatch(/SYNTHETIC_HTML_CANARY|landing/iu);
    });
  }, 30_000);
});

function listen(server: { listen: (port: number, host: string, callback: () => void) => void; once: (event: string, listener: (error: Error) => void) => void }): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
}

function closeServer(server: { listening: boolean; close: (callback: (error?: Error) => void) => void }): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!server.listening) return resolve();
    server.close((error) => error ? reject(error) : resolve());
  });
}
