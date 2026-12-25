import { describe, expect, it, vi } from "vitest";
import {
  handlePublicAuditCaptureLineV1,
  PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
  type PublicAuditCaptureLauncherV1,
} from "./public-audit-capture-runner-v1.js";
import { openPublicAuditCaptureSessionBrowserV1 } from "./public-audit-capture-session-browser-v1.js";

const request = { protocolVersion: 1 as const, requestId: "123e4567-e89b-42d3-a456-426614174000", hostname: "example.org" };

/** Navegador falso cuya navegación falla por un cambio de red. */
const launch = (async () => ({
  newContext: async () => ({
    newPage: async () => ({
      goto: async () => { throw new Error("page.goto: net::ERR_NETWORK_CHANGED at https://example.org/"); },
      url: () => "about:blank",
      waitForTimeout: async () => undefined,
    }),
    newCDPSession: async () => ({
      send: async () => ({}), on: () => undefined, off: () => undefined, detach: async () => undefined,
    }),
    close: async () => undefined,
  }),
  close: async () => undefined,
})) as unknown as PublicAuditCaptureLauncherV1;

describe("public capture network cause", () => {
  it("reaches the internal caller of the one-shot runner and stays out of its output", async () => {
    const onNetworkFailure = vi.fn<(cause: string) => void>();
    const output = await handlePublicAuditCaptureLineV1(
      JSON.stringify(request), PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, launch, onNetworkFailure,
    );

    expect(onNetworkFailure.mock.calls).toEqual([["network_changed"]]);
    expect(output).toContain("capture_navigation_failed");
    expect(output).not.toMatch(/ERR_|network_changed/u);
  });

  it("reaches the internal caller of the session browser", async () => {
    const onNetworkFailure = vi.fn<(cause: string) => void>();
    const driver = await openPublicAuditCaptureSessionBrowserV1({
      request,
      proxyUrl: PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
      signal: new AbortController().signal,
      launch,
      onNetworkFailure,
    });
    await driver.navigate().catch(() => undefined);
    await driver.close();

    expect(onNetworkFailure.mock.calls).toEqual([["network_changed"]]);
  });
});
