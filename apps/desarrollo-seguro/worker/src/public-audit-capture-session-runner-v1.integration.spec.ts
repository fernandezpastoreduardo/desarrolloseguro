import { connect as connectSocket } from "node:net";
import { createRequire } from "node:module";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createHttpServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, type PublicAuditCaptureLauncherV1 } from "./public-audit-capture-runner-v1.js";
import { openPublicAuditCaptureSessionBrowserV1 } from "./public-audit-capture-session-browser-v1.js";
import { runPublicAuditCaptureSessionProtocolV1 } from "./public-audit-capture-session-runner-v1.js";

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)("../test/fixtures/https-fixture.cjs") as {
  createEphemeralHttpsFixture: () => { certificate: string; privateKey: string };
};
const fixtureHost = "scan-fixture.example.net";
const closers: Array<() => Promise<void>> = [];

afterEach(async () => { await Promise.all(closers.splice(0).map((close) => close())); });

describe("public audit consent session browser integration", () => {
  it("opens and closes Chromium with the default bound launcher before navigating", async () => {
    const driver = await openPublicAuditCaptureSessionBrowserV1({
      request: {
        protocolVersion: 1,
        requestId: "123e4567-e89b-42d3-a456-426614174099",
        hostname: fixtureHost,
      },
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
    });
    expect(driver).toMatchObject({ navigate: expect.any(Function), close: expect.any(Function) });
    await driver.close();
  }, 30_000);

  it("captures a local CMP, applies one accessible rejection, and emits a second snapshot", async () => {
    const tls = createEphemeralHttpsFixture();
    const site = createHttpsServer({ key: tls.privateKey, cert: tls.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<main><h1>Cookie choices</h1><input value='private-canary@example.test'><button onclick=\"this.parentElement.textContent='Rejection processed'\">Reject optional cookies</button></main>");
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

    let pageNavigations = 0;
    let clicks = 0;
    const launch: PublicAuditCaptureLauncherV1 = async (options) => {
      const browser = await chromium.launch({
        ...options,
        proxy: { server: `http://127.0.0.1:${proxyAddress.port}` },
        args: [...options.args, "--ignore-certificate-errors"],
      });
      const newContext = browser.newContext.bind(browser);
      browser.newContext = (async (...args) => {
        const context = await newContext(...args);
        const newPage = context.newPage.bind(context);
        context.newPage = (async (...pageArgs) => {
          const page = await newPage(...pageArgs);
          const goto = page.goto.bind(page);
          page.goto = (async (...gotoArgs) => { pageNavigations += 1; return goto(...gotoArgs); }) as typeof page.goto;
          const getByRole = page.getByRole.bind(page);
          page.getByRole = ((...roleArgs) => {
            const locator = getByRole(...roleArgs);
            const click = locator.click.bind(locator);
            locator.click = (async (...clickArgs) => { clicks += 1; return click(...clickArgs); }) as typeof locator.click;
            return locator;
          }) as typeof page.getByRole;
          return page;
        }) as typeof context.newPage;
        return context;
      }) as typeof browser.newContext;
      return browser as unknown as Awaited<ReturnType<PublicAuditCaptureLauncherV1>>;
    };

    const request = {
      protocolVersion: 1 as const,
      requestId: "123e4567-e89b-42d3-a456-426614174000",
      hostname: fixtureHost,
    };
    const startLine = JSON.stringify({ protocolVersion: 1, kind: "start", request });
    const outputs: Array<Record<string, unknown>> = [];
    const result = await runPublicAuditCaptureSessionProtocolV1({
      startLine,
      receiveLine: async () => {
        const baseline = outputs[0] as unknown as {
          snapshotId: string;
          requestId: string;
          turnId: number;
          consentUi: { nodes: Array<{ role: string; text: string }> };
        };
        const controls = baseline.consentUi.nodes;
        const nodeIndex = controls.findIndex(({ role, text }) => role === "button" && text === "Reject optional cookies");
        return JSON.stringify({
          protocolVersion: 1, kind: "reject", requestId: baseline.requestId, turnId: baseline.turnId,
          snapshotId: baseline.snapshotId, phase: "before_consent",
          selection: { intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex },
        });
      },
      sendLine: async (line) => { outputs.push(JSON.parse(line) as Record<string, unknown>); },
      openDriver: (parsedRequest, signal) => openPublicAuditCaptureSessionBrowserV1({
        request: parsedRequest,
        proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
        signal,
        launch,
      }),
      signal: new AbortController().signal,
    });

    expect(result).toEqual({ status: "rejected", causeCode: null });
    expect(outputs).toHaveLength(2);
    expect(outputs[0]).toMatchObject({ kind: "snapshot", turnId: 1, phase: "before_consent" });
    expect(outputs[1]).toMatchObject({ kind: "result", status: "applied", phase: "rejected", snapshot: { turnId: 2, phase: "rejected" } });
    expect(pageNavigations).toBe(1);
    expect(clicks).toBe(1);
    expect(JSON.stringify(outputs)).not.toContain("private-canary@example.test");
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
