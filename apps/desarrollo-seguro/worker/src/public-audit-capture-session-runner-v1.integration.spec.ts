import { connect as connectSocket } from "node:net";
import { createRequire } from "node:module";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createHttpServer } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { chromium } from "playwright";
import { PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, type PublicAuditCaptureLauncherV1 } from "./public-audit-capture-runner-v1.js";
import { openPublicAuditCaptureSessionBrowserV1 } from "./public-audit-capture-session-browser-v1.js";
import { repeatOnReportedHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";
import { runPublicAuditCaptureSessionProtocolV1 } from "./public-audit-capture-session-runner-v1.js";
import { createPublicAuditLunaAcceptedConsentInspectionV1 } from "./public-audit-luna-accepted-consent-inspection-v1.js";
import { authorizePublicAuditConsentWithdrawalV1 } from "./public-audit-consent-withdrawal-policy-v1.js";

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

  it.each([
    { branch: "rejection", kind: "reject", intent: "reject_optional", label: "Reject optional cookies", phase: "rejected" },
    { branch: "acceptance", kind: "accept", intent: "accept_all", label: "Accept all cookies", phase: "accepted" },
  ] as const)("captures a local CMP and applies one accessible $branch action in the same browser session", async ({
    kind, intent, label, phase,
  }) => {
    await repeatOnReportedHostNetworkChange(async (onNetworkFailure) => {
      const tls = createEphemeralHttpsFixture();
      const site = createHttpsServer({ key: tls.privateKey, cert: tls.certificate }, (_request, response) => {
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
        response.end(`<!doctype html><html><body><main><h1>Cookie choices</h1>
          <input value="private-canary@example.test">
          <button id="google-analytics" type="button" role="switch" aria-label="Google Analytics" aria-checked="false">Google Analytics</button>
          <button id="reject">Reject optional cookies</button>
          <button id="accept">Accept all cookies</button>
          <button id="withdraw">Withdraw consent</button>
          <script>
            const toggle = document.querySelector('#google-analytics');
            toggle.setAttribute('aria-checked', String(localStorage.getItem('google-analytics') === 'on'));
            document.querySelector('#accept').addEventListener('click', () => localStorage.setItem('google-analytics', 'on'));
            document.querySelector('#withdraw').addEventListener('click', () => localStorage.removeItem('google-analytics'));
            document.querySelector('#reject').addEventListener('click', () => localStorage.removeItem('google-analytics'));
          </script>
        </main></body></html>`);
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
      let pageReloads = 0;
      let clicks = 0;
      const rawCheckedPropertyShapes: Array<{ propertyKeys: string[]; valueKeys: string[]; valueType: string; propertyValueType: unknown; stateValue: unknown }> = [];
      const launch: PublicAuditCaptureLauncherV1 = async (options) => {
        const browser = await chromium.launch({
          ...options,
          proxy: { server: `http://127.0.0.1:${proxyAddress.port}` },
          args: [...options.args, "--ignore-certificate-errors"],
        });
        const newContext = browser.newContext.bind(browser);
        browser.newContext = (async (...args) => {
          const context = await newContext(...args);
          const newCDPSession = context.newCDPSession.bind(context);
          context.newCDPSession = (async (...sessionArgs) => {
            const session = await newCDPSession(...sessionArgs);
            const send = session.send.bind(session);
            session.send = (async (method: string, ...params: unknown[]) => {
              const result: unknown = await send(method as never, ...params as never[]);
              if (method === "Accessibility.getFullAXTree" && typeof result === "object" && result !== null &&
                  "nodes" in result && Array.isArray(result.nodes)) {
                rawCheckedPropertyShapes.push(...result.nodes.flatMap((node: unknown) => {
                  if (typeof node !== "object" || node === null || !("role" in node) ||
                      typeof node.role !== "object" || node.role === null || !("value" in node.role) ||
                      !["checkbox", "switch"].includes(String(node.role.value)) ||
                      !("properties" in node) || !Array.isArray(node.properties)) return [];
                  return node.properties.flatMap((property: unknown) => {
                    if (typeof property !== "object" || property === null || !("name" in property) ||
                        property.name !== "checked" || !("value" in property)) return [];
                    const value = property.value;
                    return [{
                      propertyKeys: Object.keys(property),
                      valueType: typeof value,
                      valueKeys: typeof value === "object" && value !== null ? Object.keys(value) : [],
                      propertyValueType: typeof value === "object" && value !== null && "type" in value ? value.type : null,
                      stateValue: typeof value === "object" && value !== null && "value" in value &&
                        (typeof value.value === "boolean" || typeof value.value === "string") ? value.value : null,
                    }];
                  });
                }));
              }
              return result;
            }) as typeof session.send;
            return session;
          }) as typeof context.newCDPSession;
          const newPage = context.newPage.bind(context);
          context.newPage = (async (...pageArgs) => {
            const page = await newPage(...pageArgs);
            const goto = page.goto.bind(page);
            page.goto = (async (...gotoArgs) => { pageNavigations += 1; return goto(...gotoArgs); }) as typeof page.goto;
            const reload = page.reload.bind(page);
            page.reload = (async (...reloadArgs) => { pageReloads += 1; return reload(...reloadArgs); }) as typeof page.reload;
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
      let actionSent = false;
      let reloadSent = false;
      let withdrawalSent = false;
      let withdrawalReloadSent = false;
      const result = await runPublicAuditCaptureSessionProtocolV1({
        startLine,
        receiveLine: async () => {
          if (actionSent && kind === "accept" && !reloadSent) {
            reloadSent = true;
            const actionResult = outputs[1] as unknown as {
              snapshot: { snapshotId: string; requestId: string; turnId: number };
            };
            return JSON.stringify({
              protocolVersion: 1,
              kind: "reload_after_accept",
              requestId: actionResult.snapshot.requestId,
              turnId: actionResult.snapshot.turnId,
              snapshotId: actionResult.snapshot.snapshotId,
              phase: "accepted",
            });
          }
          if (reloadSent && kind === "accept" && !withdrawalSent) {
            withdrawalSent = true;
            const acceptedSnapshot = outputs[2] as unknown as {
              requestId: string; turnId: number; snapshotId: string; phase: string;
              consentUi: { status: string; phase: string; nodes: Array<{ role: string; text: string }> };
            };
            const withdrawalIndex = acceptedSnapshot.consentUi.nodes.findIndex((node) => node.text === "Withdraw consent");
            const inspection = createPublicAuditLunaAcceptedConsentInspectionV1({
              interpret: async (capture) => {
                expect(capture.phase).toBe("accepted");
                expect(capture.nodes.some(({ text }) => text.includes("private-canary@example.test"))).toBe(false);
                return {
                  policyVersion: "public-audit-consent-ui-interpretation-v1",
                  bannerPresence: "visible",
                  certainty: "confirmed",
                  controls: [{ intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: withdrawalIndex, certainty: "confirmed" }],
                };
              },
            });
            const inspected = await inspection.execute({
              snapshotInput: acceptedSnapshot,
              requestInput: request,
              signal: new AbortController().signal,
            });
            if (inspected.status !== "inspected") throw new Error("fixture_luna_inspection_failed");
            const authorization = authorizePublicAuditConsentWithdrawalV1(inspected.interpretation, acceptedSnapshot.consentUi);
            if (authorization.status !== "authorized") throw new Error("fixture_withdrawal_policy_failed");
            return JSON.stringify({
              protocolVersion: 1, kind: "withdraw", requestId: acceptedSnapshot.requestId,
              turnId: 3, snapshotId: acceptedSnapshot.snapshotId, phase: "accepted", selection: authorization.selection,
            });
          }
          if (withdrawalSent && !withdrawalReloadSent && kind === "accept") {
            withdrawalReloadSent = true;
            const withdrawalResult = outputs[3] as unknown as {
              snapshot: { requestId: string; turnId: number; snapshotId: string; phase: string };
            };
            return JSON.stringify({
              protocolVersion: 1, kind: "reload_after_withdrawal",
              requestId: withdrawalResult.snapshot.requestId, turnId: 4,
              snapshotId: withdrawalResult.snapshot.snapshotId, phase: "after_withdrawal",
            });
          }
          if (withdrawalReloadSent) return JSON.stringify({ protocolVersion: 1, kind: "close", requestId: request.requestId, turnId: 6 });
          const baseline = outputs[0] as unknown as {
            snapshotId: string;
            requestId: string;
            turnId: number;
            consentUi: { nodes: Array<{ role: string; text: string }> };
          };
          const controls = baseline.consentUi.nodes;
          const nodeIndex = controls.findIndex((control) => control.role === "button" && control.text === label);
          actionSent = true;
          return JSON.stringify({
            protocolVersion: 1, kind, requestId: baseline.requestId, turnId: baseline.turnId,
            snapshotId: baseline.snapshotId, phase: "before_consent",
            selection: { intent, role: "button", label, nodeIndex },
          });
        },
        sendLine: async (line) => { outputs.push(JSON.parse(line) as Record<string, unknown>); },
        openDriver: (parsedRequest, signal) => openPublicAuditCaptureSessionBrowserV1({
          request: parsedRequest,
          proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
          signal,
          launch,
          onNetworkFailure,
        }),
        signal: new AbortController().signal,
      });

      expect(result).toEqual({ status: phase === "accepted" ? "withdrawal_reloaded" : "rejected", causeCode: null });
      expect(outputs).toHaveLength(phase === "accepted" ? 5 : 2);
      expect(outputs[0]).toMatchObject({ kind: "snapshot", turnId: 1, phase: "before_consent" });
      expect(outputs[1]).toMatchObject({ kind: "result", status: "applied", phase, snapshot: { turnId: 2, phase } });
      if (phase === "accepted") {
        expect(outputs[2]).toMatchObject({ kind: "snapshot", turnId: 3, phase: "accepted" });
        expect(rawCheckedPropertyShapes.length).toBeGreaterThan(0);
        expect(new Set(rawCheckedPropertyShapes.map(({ propertyValueType }) => propertyValueType))).toEqual(new Set(["tristate"]));
        expect(rawCheckedPropertyShapes.every(({ propertyKeys, valueKeys, valueType }) =>
          valueType === "object" && propertyKeys.includes("name") && propertyKeys.includes("value") &&
          valueKeys.includes("type") && valueKeys.includes("value"))).toBe(true);
        expect(new Set(rawCheckedPropertyShapes.map(({ stateValue }) => stateValue))).toEqual(new Set(["true", "false"]));
        expect((outputs[2]?.consentUi as { nodes: Array<{ role: string; text: string; states: Record<string, boolean> }> }).nodes)
          .toContainEqual(expect.objectContaining({ role: "switch", text: "Google Analytics",
            states: expect.objectContaining({ visible: true, checked: true }) }));
        expect((outputs[2]?.navigation as { timeline: { events: Array<{ phaseAtStart: string }> } }).timeline.events)
          .toContainEqual(expect.objectContaining({ phaseAtStart: "accepted" }));
        expect(outputs[3]).toMatchObject({
          kind: "result", turnId: 3, status: "applied", phase: "after_withdrawal",
          snapshot: { turnId: 4, phase: "after_withdrawal", consentUi: { phase: "after_withdrawal" } },
        });
        expect(outputs[4]).toMatchObject({ kind: "snapshot", turnId: 5, phase: "after_withdrawal_reload" });
        expect((outputs[4]?.consentUi as { nodes: Array<{ role: string; text: string; states: Record<string, boolean> }> }).nodes)
          .toContainEqual(expect.objectContaining({ role: "switch", text: "Google Analytics",
            states: expect.objectContaining({ visible: true, checked: false }) }));
      }
      expect(pageNavigations).toBe(1);
      expect(pageReloads).toBe(phase === "accepted" ? 2 : 0);
      expect(clicks).toBe(phase === "accepted" ? 2 : 1);
      expect(JSON.stringify(outputs)).not.toContain("private-canary@example.test");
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
