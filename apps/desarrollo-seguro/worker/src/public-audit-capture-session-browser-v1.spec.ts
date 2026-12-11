import { describe, expect, it, vi } from "vitest";
import type { PublicAuditCaptureLauncherV1 } from "./public-audit-capture-runner-v1.js";
import { PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 } from "./public-audit-capture-runner-v1.js";
import { openPublicAuditCaptureSessionBrowserV1 } from "./public-audit-capture-session-browser-v1.js";

const request = {
  protocolVersion: 1 as const,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/",
};
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

describe("public audit capture session browser v1", () => {
  it("keeps one Chromium page and CDP observer across before and rejected snapshots", async () => {
    const calls: string[] = [];
    const page = {
      goto: vi.fn(async () => { calls.push("goto"); return {}; }),
      url: () => "https://example.org/",
      waitForTimeout: async () => undefined,
      locator: () => ({}),
      screenshot: async () => png,
      viewportSize: () => ({ width: 1280, height: 800 }),
      getByRole: vi.fn(() => ({
        count: async () => 1,
        isVisible: async () => true,
        isEnabled: async () => true,
        click: async () => { calls.push("click"); },
      })),
    };
    const session = {
      send: vi.fn(async (method: string) => {
        calls.push(method);
        if (method === "Accessibility.getFullAXTree") return { nodes: [
          { role: { value: "button" }, name: { value: "Reject optional cookies" }, properties: [{ name: "disabled", value: { value: false } }] },
        ] };
        return {};
      }),
      on: vi.fn(),
      off: vi.fn(),
      detach: vi.fn(async () => { calls.push("detach"); }),
    };
    const context = {
      newPage: async () => page,
      newCDPSession: async () => session,
      close: vi.fn(async () => { calls.push("context:close"); }),
    };
    const browser = {
      newContext: async () => context,
      close: vi.fn(async () => { calls.push("browser:close"); }),
    };
    const launch: PublicAuditCaptureLauncherV1 = vi.fn(async () => browser as never);
    const driver = await openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
      launch,
    });

    const before = await driver.navigate();
    expect(before).toMatchObject({ turnId: 1, phase: "before_consent", navigation: { status: "complete" } });
    const action = await driver.reject({
      intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0,
    }, before.consentUi);
    expect(action).toMatchObject({ status: "applied", phase: "rejected" });
    driver.setRejectedPhase();
    const after = await driver.rejectedSnapshot();
    await driver.close();

    expect(after).toMatchObject({ turnId: 2, phase: "rejected", consentUi: { phase: "rejected" } });
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ proxy: { server: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1 } }));
    expect(page.goto).toHaveBeenCalledOnce();
    expect(page.getByRole).toHaveBeenCalledWith("button", { name: "Reject optional cookies", exact: true });
    expect(calls.filter((call) => call === "click")).toHaveLength(1);
    expect(calls.indexOf("click")).toBeLessThan(calls.indexOf("context:close"));
    expect(calls.indexOf("context:close")).toBeLessThan(calls.indexOf("browser:close"));
  });

  it("keeps one Chromium page and CDP observer through accepted phase capture", async () => {
    const calls: string[] = [];
    const page = {
      goto: vi.fn(async () => { calls.push("goto"); return {}; }),
      reload: vi.fn(async () => { calls.push("reload"); return {}; }),
      url: () => "https://example.org/",
      waitForTimeout: async () => undefined,
      locator: () => ({}),
      screenshot: async () => png,
      viewportSize: () => ({ width: 1280, height: 800 }),
      getByRole: vi.fn(() => ({
        count: async () => 1,
        isVisible: async () => true,
        isEnabled: async () => true,
        click: async () => { calls.push("click"); },
      })),
    };
    const session = {
      send: vi.fn(async (method: string) => {
        calls.push(method);
        if (method === "Accessibility.getFullAXTree") return { nodes: [
          { role: { value: "button" }, name: { value: "Reject optional cookies" }, properties: [{ name: "disabled", value: { value: false } }] },
          { role: { value: "button" }, name: { value: "Accept all cookies" }, properties: [{ name: "disabled", value: { value: false } }] },
        ] };
        return {};
      }),
      on: vi.fn(),
      off: vi.fn(),
      detach: vi.fn(async () => { calls.push("detach"); }),
    };
    const context = {
      newPage: async () => page,
      newCDPSession: async () => session,
      close: vi.fn(async () => { calls.push("context:close"); }),
    };
    const browser = {
      newContext: async () => context,
      close: vi.fn(async () => { calls.push("browser:close"); }),
    };
    const launch: PublicAuditCaptureLauncherV1 = vi.fn(async () => browser as never);
    const driver = await openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
      launch,
    });

    const before = await driver.navigate();
    const action = await driver.accept({
      intent: "accept_all", role: "button", label: "Accept all cookies", nodeIndex: 1,
    }, before.consentUi);
    expect(action).toMatchObject({ status: "applied", phase: "accepted" });
    driver.setAcceptedPhase();
    const after = await driver.acceptedSnapshot();
    const reloaded = await driver.reloadAfterAccept();
    await driver.close();

    expect(after).toMatchObject({ turnId: 2, phase: "accepted", consentUi: { phase: "accepted" } });
    expect(reloaded).toMatchObject({ turnId: 3, phase: "accepted", consentUi: { phase: "accepted" } });
    expect(page.goto).toHaveBeenCalledOnce();
    expect(page.reload).toHaveBeenCalledOnce();
    expect(page.getByRole).toHaveBeenCalledWith("button", { name: "Accept all cookies", exact: true });
    expect(calls.filter((call) => call === "click")).toHaveLength(1);
    expect(calls.indexOf("click")).toBeLessThan(calls.indexOf("reload"));
    expect(calls.indexOf("click")).toBeLessThan(calls.indexOf("context:close"));
  });

  it("rejects a non-fixed proxy before launching Chromium", async () => {
    const launch = vi.fn();
    await expect(openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: "http://attacker.example:3128",
      signal: new AbortController().signal,
      launch: launch as never,
    })).rejects.toThrow("public_audit_capture_session_proxy_invalid");
    expect(launch).not.toHaveBeenCalled();
  });

  it("reports only an allowlisted startup stage when Chromium launch fails", async () => {
    const launch = vi.fn(async () => { throw new Error("private startup details /var/run/secret"); });
    await expect(openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
      launch: launch as never,
    })).rejects.toMatchObject({ message: "public_audit_capture_session_browser_launch_failed" });
  });

  it("distinguishes an observer startup failure without forwarding CDP error text", async () => {
    const context = {
      newPage: async () => ({}) as never,
      newCDPSession: async () => ({
        send: async () => { throw new Error("private CDP details"); },
        on: vi.fn(),
        off: vi.fn(),
        detach: vi.fn(async () => undefined),
      }),
      close: vi.fn(async () => undefined),
    };
    const browser = { newContext: async () => context, close: vi.fn(async () => undefined) };
    const launch: PublicAuditCaptureLauncherV1 = vi.fn(async () => browser as never);
    const driver = await openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
      launch,
    });
    const snapshot = await driver.navigate();
    await driver.close();
    expect(snapshot.navigation).toMatchObject({ status: "failed", causeCode: "capture_protocol_failed" });
    expect(JSON.stringify(snapshot)).not.toContain("private CDP details");
  });
});
