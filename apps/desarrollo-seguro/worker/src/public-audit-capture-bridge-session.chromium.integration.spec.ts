import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect as connectSocket } from "node:net";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createHttpServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import {
  createPublicAuditCaptureBridgeByteBudgetV1,
} from "./public-audit-capture-bridge-frame-v1.js";
import { runPublicAuditCaptureBridgeClientV1 } from "./public-audit-capture-bridge-client-v1.js";
import { openPublicAuditCaptureBridgeSessionAdapterV1 } from "./public-audit-capture-bridge-session-adapter-v1.js";
import { listenPublicAuditCaptureBridgeServerV1 } from "./public-audit-capture-bridge-server-v1.js";
import { PublicAuditCaptureRendezvousRegistryV1 } from "./public-audit-capture-rendezvous-registry-v1.js";
import { openPublicAuditCaptureSessionBrowserV1 } from "./public-audit-capture-session-browser-v1.js";
import { PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 } from "./public-audit-capture-runner-v1.js";
import type { PublicAuditCaptureLauncherV1 } from "./public-audit-capture-runner-v1.js";
import { repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";

const analysisId = "123e4567-e89b-42d3-a456-426614174220";
const fixtureHost = "scan-fixture.example.net";
const privateCanary = "private-canary@example.test";
const { createEphemeralHttpsFixture } = createRequire(import.meta.url)("../test/fixtures/https-fixture.cjs") as {
  createEphemeralHttpsFixture: () => { certificate: string; privateKey: string };
};

describe("public audit capture bridge Chromium integration", () => {
  let directory: string | undefined;
  let closeBridge: (() => Promise<void>) | undefined;
  let proxy: ReturnType<typeof createHttpServer> | undefined;
  let site: ReturnType<typeof createHttpsServer> | undefined;

  async function cleanup(): Promise<void> {
    await closeBridge?.();
    closeBridge = undefined;
    await Promise.all([proxy, site].filter(Boolean).map((server) => closeServer(server!)));
    proxy = undefined;
    site = undefined;
    if (directory) await rm(directory, { recursive: true, force: true });
    directory = undefined;
  }

  afterEach(cleanup);

  it("captures rejection then acceptance and withdrawal in fresh local Chromium contexts", async () => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      await cleanup();
      directory = await mkdtemp(join(tmpdir(), "ds-capture-bridge-chromium-"));
      const socketPath = join(directory, "capture-bridge.sock");
      const directoryStat = await stat(directory);
      const tls = createEphemeralHttpsFixture();
      site = createHttpsServer({ key: tls.privateKey, cert: tls.certificate }, (_request, response) => {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html><body><main><h1>Cookie choices</h1>
          <input value="${privateCanary}">
          <button id="analytics" type="button" role="switch" aria-label="Analytics tracking" aria-checked="false">Analytics tracking</button>
          <button id="reject" type="button">Reject optional cookies</button>
          <button id="accept" type="button">Accept all</button>
          <button id="withdraw" type="button">Withdraw consent</button>
          <script>
            const analytics = document.querySelector('#analytics');
            const reflect = () => analytics.setAttribute('aria-checked', String(localStorage.getItem('analytics') === 'on'));
            reflect();
            document.querySelector('#accept').addEventListener('click', () => { localStorage.setItem('analytics', 'on'); reflect(); });
            document.querySelector('#withdraw').addEventListener('click', () => { localStorage.removeItem('analytics'); reflect(); });
            document.querySelector('#reject').addEventListener('click', () => { localStorage.removeItem('analytics'); reflect(); });
          </script>
        </main></body></html>`);
      });
      await listen(site);
      const siteAddress = site.address();
      if (!siteAddress || typeof siteAddress === "string") throw new Error("fixture_listener_invalid");

      proxy = createHttpServer();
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

      let chromiumBrowsersClosed = 0;
      const launch: PublicAuditCaptureLauncherV1 = async (options) => {
        const browser = await chromium.launch({
          ...options,
          proxy: { server: `http://127.0.0.1:${proxyAddress.port}` },
          args: [...options.args, "--ignore-certificate-errors"],
        });
        const closeBrowser = browser.close.bind(browser);
        browser.close = async () => {
          await closeBrowser();
          chromiumBrowsersClosed += 1;
        };
        return browser as unknown as Awaited<ReturnType<PublicAuditCaptureLauncherV1>>;
      };
      let browserContextsOpened = 0;
      const diagnostics: Array<{ stage: string; causeCode: string }> = [];
      const rendezvousRegistry = new PublicAuditCaptureRendezvousRegistryV1();
      const rendezvous = rendezvousRegistry.register({
        analysisId,
        hostname: fixtureHost,
        genericRequestId: randomUUID(),
        signal: new AbortController().signal,
        deadlineAt: Date.now() + 30_000,
      });
      if (!rendezvous) throw new Error("chromium_rendezvous_unavailable");
      rendezvous.markGenericTerminal();
      const coordinator = await listenPublicAuditCaptureBridgeServerV1({
        socketPath,
        socketUid: process.getuid?.() ?? 0,
        socketGid: directoryStat.gid,
        authorizeHostname: async (target) => { expect(target).toBe(fixtureHost); },
        rendezvousRegistry,
        createSession: async (target, signal) => {
          browserContextsOpened += 1;
          return openPublicAuditCaptureBridgeSessionAdapterV1(target, signal, (hostname, driverSignal) =>
            openPublicAuditCaptureSessionBrowserV1({
              request: { protocolVersion: 1, requestId: randomUUID(), hostname },
              proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
              signal: driverSignal,
              launch,
              onNetworkFailure,
            }));
        },
        onDiagnostic: (event) => diagnostics.push(event),
        sessionTimeoutMs: 30_000,
      });
      closeBridge = coordinator.close;

      const byteBudget = createPublicAuditCaptureBridgeByteBudgetV1();
      const common = {
        socketPath,
        expectedSocketUid: process.getuid?.() ?? 0,
        expectedSocketGid: directoryStat.gid,
        analysisId,
        hostname: fixtureHost,
        signal: new AbortController().signal,
        byteBudget,
        timeoutMs: 30_000,
      };
      const rejectionPhases: string[] = [];
      const rejectionRun = runPublicAuditCaptureBridgeClientV1({
        ...common,
        scenario: "reject",
        onSnapshot: async (snapshot) => {
          rejectionPhases.push(snapshot.phase);
          expect(snapshot).not.toHaveProperty("hostname");
          expect(snapshot.nodes.some(({ text }) => text.includes(privateCanary))).toBe(false);
          if (snapshot.phase === "before_consent") {
            return command(snapshot, "reject", "Reject optional cookies");
          }
          return { kind: "close" };
        },
      });
      await expect(rejectionRun.catch((error: unknown) => {
        throw new Error(`bridge diagnostics: ${JSON.stringify(diagnostics)}`, { cause: error });
      })).resolves.toEqual({ status: "closed" });
      const afterRejectBytes = byteBudget.bytesUsed;

      const acceptancePhases: string[] = [];
      const finalToggleStates: boolean[] = [];
      const acceptanceRun = runPublicAuditCaptureBridgeClientV1({
        ...common,
        scenario: "accept_withdraw",
        onSnapshot: async (snapshot, png) => {
          acceptancePhases.push(snapshot.phase);
          expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
          expect(snapshot).not.toHaveProperty("hostname");
          expect(JSON.stringify(snapshot)).not.toContain(privateCanary);
          if (snapshot.phase === "before_consent") return command(snapshot, "accept", "Accept all");
          if (snapshot.phase === "accepted" && snapshot.turnId === 2) {
            return { protocolVersion: 1, kind: "reload_after_accept", requestId: snapshot.requestId, turnId: 2,
              snapshotId: snapshot.snapshotId, phase: "accepted" };
          }
          if (snapshot.phase === "accepted" && snapshot.turnId === 3) {
            return command(snapshot, "withdraw", "Withdraw consent");
          }
          if (snapshot.phase === "after_withdrawal" && snapshot.turnId === 4) {
            return { protocolVersion: 1, kind: "reload_after_withdrawal", requestId: snapshot.requestId, turnId: 4,
              snapshotId: snapshot.snapshotId, phase: "after_withdrawal" };
          }
          if (snapshot.phase === "after_withdrawal_reload") {
            const analytics = snapshot.nodes.find(({ text }) => text === "Analytics tracking");
            expect(analytics?.role).toBe("switch");
            finalToggleStates.push(analytics?.states.checked ?? false);
          }
          return { kind: "close" };
        },
      });
      await expect(acceptanceRun.catch((error: unknown) => {
        throw new Error(`bridge diagnostics: ${JSON.stringify({ diagnostics, acceptancePhases, browserContextsOpened })}`, { cause: error });
      })).resolves.toEqual({ status: "closed" });

      expect(rejectionPhases).toEqual(["before_consent", "rejected"]);
      expect(acceptancePhases).toEqual([
        "before_consent", "accepted", "accepted", "after_withdrawal", "after_withdrawal_reload",
      ]);
      expect(finalToggleStates).toEqual([false]);
      expect(browserContextsOpened).toBe(2);
      expect(chromiumBrowsersClosed).toBe(2);
      expect(byteBudget.bytesUsed).toBeGreaterThan(afterRejectBytes);
    });
  }, 60_000);
});

function command(
  snapshot: { requestId: string; turnId: number; snapshotId: string; phase: string; nodes: Array<{ role: string; text: string }> },
  kind: "reject" | "accept" | "withdraw",
  label: string,
) {
  const index = snapshot.nodes.findIndex((node) => node.role === "button" && node.text === label);
  expect(index).toBeGreaterThanOrEqual(0);
  const intent = kind === "reject" ? "reject_all" : kind === "accept" ? "accept_all" : "withdraw";
  return {
    protocolVersion: 1,
    kind,
    requestId: snapshot.requestId,
    turnId: snapshot.turnId,
    snapshotId: snapshot.snapshotId,
    phase: snapshot.phase,
    selection: { intent, role: "button", label, nodeIndex: index },
  };
}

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
