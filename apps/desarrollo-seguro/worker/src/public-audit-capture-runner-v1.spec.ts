import { describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import {
  handlePublicAuditCaptureLineV1,
  PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1,
  PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1,
  type PublicAuditCaptureLauncherV1,
} from "./public-audit-capture-runner-v1.js";

const request = {
  protocolVersion: 1,
  requestId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  targetUrl: "https://example.org/privacy",
};

describe("public audit capture runner v1", () => {
  it("uses only the fixed proxy and returns a partial run without raw traffic", async () => {
    let launchOptions: unknown;
    let navigatedUrl: string | undefined;
    const launch = vi.fn(async (options) => {
      launchOptions = options;
      return fakeBrowser(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), (url) => { navigatedUrl = url; });
    }) as unknown as PublicAuditCaptureLauncherV1;

    const output = await handlePublicAuditCaptureLineV1(JSON.stringify(request), PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, launch);
    const response = JSON.parse(output) as { captureStatus: string; consentUiCapture: { status: string; screenshotBase64: string | null }; run: Record<string, unknown> };
    const run = response.run as Record<string, unknown>;

    expect(launchOptions).toEqual({
      headless: true,
      proxy: { server: "http://public-capture-proxy:3128" },
      args: ["--disable-background-networking", "--no-first-run", "--no-default-browser-check"],
    });
    expect(response.captureStatus).toBe("complete");
    expect(navigatedUrl).toBe(request.targetUrl);
    expect(response.consentUiCapture.status).toBe("complete");
    expect(Buffer.from(response.consentUiCapture.screenshotBase64 ?? "", "base64").subarray(0, 8))
      .toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(run.status).toBe("incomplete");
    expect(run.lunaModelVersion).toBeNull();
    expect(JSON.stringify(response)).not.toMatch(/body|cookie|secret|payload/iu);
    expect(output.endsWith("\n")).toBe(true);
  });

  it("rejects an oversized request before launching Chromium", async () => {
    const launch = vi.fn() as unknown as PublicAuditCaptureLauncherV1;
    await expect(handlePublicAuditCaptureLineV1(" ".repeat(PUBLIC_AUDIT_CAPTURE_MAX_REQUEST_BYTES_V1 + 1),
      PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, launch)).rejects.toThrow("public_audit_capture_request_too_large");
    expect(launch).not.toHaveBeenCalled();
  });

  it("fails closed when the fixed proxy is missing or overridden", async () => {
    const launch = vi.fn() as unknown as PublicAuditCaptureLauncherV1;
    const output = await handlePublicAuditCaptureLineV1(JSON.stringify(request), "http://attacker:3128", launch);
    expect(JSON.parse(output)).toMatchObject({ captureStatus: "failed", causeCode: "capture_protocol_failed" });
    expect(launch).not.toHaveBeenCalled();
  });

  it("omits an oversized screenshot and keeps consent coverage incomplete", async () => {
    const launch = vi.fn(async () => fakeBrowser(new Uint8Array(512 * 1024 + 1))) as unknown as PublicAuditCaptureLauncherV1;
    const output = await handlePublicAuditCaptureLineV1(JSON.stringify(request), PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1, launch);
    const response = JSON.parse(output) as { consentUiCapture: { status: string; screenshotBase64: string | null }; run: { coverage: { essentialObservationStatus: string }; stages: Array<{ stage: string; causeCode?: string }> } };
    expect(response.consentUiCapture).toMatchObject({ status: "incomplete", screenshotBase64: null });
    expect(response.run.coverage.essentialObservationStatus).toBe("incomplete");
    expect(response.run.stages.find(({ stage }) => stage === "consent")?.causeCode).toBe("consent_ui_capture_incomplete");
  });

  it("does not serialize rejected input or exceptions", async () => {
    await expect(handlePublicAuditCaptureLineV1(JSON.stringify({ ...request, hostname: "example.org/?token=secret" }),
      PUBLIC_AUDIT_CAPTURE_PROXY_URL_V1)).rejects.toThrow("public_audit_capture_request_invalid");
  });

  it("keeps the built process protocol to one bounded JSON line and safe diagnostics", () => {
    const entrypoint = resolve("dist/public-audit-capture-executor-entrypoint.js");
    const single = spawnSync(process.execPath, [entrypoint], {
      input: `${JSON.stringify(request)}\n`, encoding: "utf8",
      env: { ...process.env, DS_PUBLIC_AUDIT_PROXY_URL: "http://wrong-proxy:3128" },
    });
    expect(single.status).toBe(0);
    expect(single.stderr).toBe("");
    expect(single.stdout.trim().split("\n")).toHaveLength(1);
    expect(JSON.parse(single.stdout)).toMatchObject({ captureStatus: "failed", causeCode: "capture_protocol_failed" });

    const multiple = spawnSync(process.execPath, [entrypoint], {
      input: `${JSON.stringify(request)}\n${JSON.stringify(request)}\n`, encoding: "utf8",
      env: { ...process.env, DS_PUBLIC_AUDIT_PROXY_URL: "http://wrong-proxy:3128" },
    });
    expect(multiple.status).toBe(1);
    expect(multiple.stdout).toBe("");
    expect(multiple.stderr).toBe("public_audit_capture_request_invalid\n");
  });
});

function fakeBrowser(
  screenshotBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
  onNavigate?: (url: string) => void,
) {
  const session = {
    send: async (method: string) => method === "Accessibility.getFullAXTree" ? { nodes: [] } : {},
    on: () => undefined, off: () => undefined, detach: async () => undefined,
  };
  const page = {
    goto: async (url: string) => { onNavigate?.(url); return {}; },
    url: () => request.targetUrl, waitForTimeout: async () => undefined,
    locator: () => ({}), screenshot: async () => screenshotBytes,
    viewportSize: () => ({ width: 1280, height: 800 }),
  };
  const context = {
    newPage: async () => page,
    newCDPSession: async () => session,
    close: async () => undefined,
  };
  return { newContext: async () => context, close: async () => undefined };
}
