import { describe, expect, it, vi } from "vitest";
import { createServer } from "node:https";
import { createRequire } from "node:module";
import { chromium, type CDPSession } from "playwright";
import { repeatOnHostNetworkChange } from "./public-audit-host-network-change-fixtures.js";
import { PUBLIC_AUDIT_SOURCES_V2, type PublicAuditConsentUiInterpretationV1 } from "@desarrolloseguro/core";
import type { PublicAuditCdpSessionV1 } from "./public-audit-cdp-network-interceptor-v1.js";
import { capturePublicAuditConsentUiV1 } from "./public-audit-consent-ui-capture-v1.js";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";
import { createPublicAuditLunaConsentUiResponsesClientV1 } from "./public-audit-luna-consent-ui-responses-client-v1.js";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import { createPublicAuditLunaConsentUiInspectionV1 } from "./public-audit-luna-consent-ui-inspection-v1.js";
import { createPublicAuditLunaConsentUiFlowV1 } from "./public-audit-luna-consent-ui-flow-v1.js";

const { createEphemeralHttpsFixture } = createRequire(import.meta.url)(
  "../test/fixtures/https-fixture.cjs",
) as { createEphemeralHttpsFixture: () => { certificate: string; privateKey: string } };

const validRun = () => ({
  policyVersion: "public-audit-run-v1",
  runId: "123e4567-e89b-42d3-a456-426614174000",
  hostname: "example.org",
  finalHostname: "example.org",
  profileVersion: "public-profile-1",
  deterministicRulesVersion: "rules-1",
  lunaModelVersion: "luna-production-1",
  startedAt: "2026-12-09T10:00:00.000Z",
  completedAt: "2026-12-09T10:02:00.000Z",
  status: "incomplete",
  redirectChain: [],
  stages: [
    { stage: "target_resolution", state: "complete" },
    { stage: "navigation", state: "complete" },
    { stage: "capture", state: "complete" },
    { stage: "consent", state: "complete" },
    { stage: "deterministic_checks", state: "complete" },
    { stage: "luna_analysis", state: "complete" },
    { stage: "persistence", state: "complete" },
  ],
  consentStates: { before_consent: "observed", rejected: "observed", accepted: "observed", withdrawn: "unavailable" },
  sources: [{ sourceRef: "es-lssi", version: "es-lssi-v1" }],
  observations: [{ controlId: "DS-HDR-01", phase: "before_consent", observedAt: "2026-12-09T10:00:10.000Z", outcome: "fail", severity: "moderate", certainty: "confirmed", summaryCode: "header_missing", evidenceRefs: ["evidence:headers-01"], sourceRefs: ["es-lssi"] }],
  coverage: { observedControlIds: ["DS-HDR-01"], unobserved: [{ controlId: "DS-DNS-01", stage: "deterministic_checks", causeCode: "resolver_timeout" }], essentialObservationStatus: "incomplete" },
});

const inspectResponse = { policyVersion: "public-audit-luna-response-v1", findings: [], toolRequest: { kind: "inspect_consent_ui" } };
const noRequest = { ...inspectResponse, toolRequest: null };
const sourceRequest = { ...inspectResponse, toolRequest: { kind: "retrieve_registered_source", sourceRef: "es-lssi", version: "es-lssi-v1" } };
const capture: PublicAuditConsentUiCaptureV1 = { status: "complete", causeCode: null, phase: "before_consent", viewport: { width: 1280, height: 800 }, screenshot: new Uint8Array([137, 80, 78, 71]), nodes: [{ role: "button", text: "Reject optional cookies", states: {} }] };
const interpretation: PublicAuditConsentUiInterpretationV1 = { policyVersion: "public-audit-consent-ui-interpretation-v1", bannerPresence: "visible", certainty: "confirmed", controls: [{ intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 0, certainty: "confirmed" }] };

describe("public audit Luna consent UI inspection v1", () => {
  it("does not capture or interpret when Luna has no request", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi, interpret });
    await expect(inspection.execute(noRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "no_request" });
    expect(captureConsentUi).not.toHaveBeenCalled();
    expect(interpret).not.toHaveBeenCalled();
  });

  it("captures once and sends only a complete result for one visual interpretation", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi, interpret });
    const controller = new AbortController();

    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, controller.signal))
      .resolves.toEqual({ status: "interpreted", interpretation });
    expect(captureConsentUi).toHaveBeenCalledOnce();
    expect(interpret).toHaveBeenCalledOnce();
    expect(interpret).toHaveBeenCalledWith(capture, { signal: controller.signal });
  });

  it("does not send an incomplete capture to vision", async () => {
    const incomplete = { ...capture, status: "incomplete" as const, causeCode: "capture_budget_exceeded" as const, screenshot: null };
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi: vi.fn().mockResolvedValue(incomplete), interpret });
    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "capture_incomplete", causeCode: "capture_budget_exceeded" });
    expect(interpret).not.toHaveBeenCalled();
  });

  it("passes through unsupported request and cancellation without touching the model", async () => {
    const captureConsentUi = vi.fn().mockResolvedValue(capture);
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi, interpret });
    await expect(inspection.execute(sourceRequest, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "unsupported_request" });
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, cancelled.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(captureConsentUi).not.toHaveBeenCalled();
    expect(interpret).not.toHaveBeenCalled();
  });

  it("discards capture on cancellation and maps provider failures safely", async () => {
    const duringCapture = new AbortController();
    const cancellingCapture = vi.fn(async () => { duringCapture.abort(); return capture; });
    const interpret = vi.fn().mockResolvedValue(interpretation);
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi: cancellingCapture, interpret });
    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, duringCapture.signal))
      .resolves.toEqual({ status: "cancelled" });
    expect(interpret).not.toHaveBeenCalled();

    const failing = createPublicAuditLunaConsentUiInspectionV1({
      captureConsentUi: vi.fn().mockResolvedValue(capture),
      interpret: vi.fn().mockRejectedValue(new PublicAuditLunaResponsesErrorV1("timeout")),
    });
    const failedResult = await failing.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);
    expect(failedResult).toEqual({ status: "interpretation_unavailable", causeCode: "timeout" });
    expect(JSON.stringify(failedResult)).not.toContain("timeout stack");
  });

  it("discards a successful interpretation if cancellation arrives while vision is pending", async () => {
    const controller = new AbortController();
    const interpret = vi.fn(async () => { controller.abort(); return interpretation; });
    const inspection = createPublicAuditLunaConsentUiInspectionV1({ captureConsentUi: vi.fn().mockResolvedValue(capture), interpret });
    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, controller.signal))
      .resolves.toEqual({ status: "cancelled" });
  });

  it("revalidates interpretation output against the exact captured nodes", async () => {
    const invalid = { ...interpretation, controls: [{ ...interpretation.controls[0], label: "Accept all" }] };
    const inspection = createPublicAuditLunaConsentUiInspectionV1({
      captureConsentUi: vi.fn().mockResolvedValue(capture),
      interpret: vi.fn().mockResolvedValue(invalid),
    });
    await expect(inspection.execute(inspectResponse, validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal))
      .resolves.toEqual({ status: "interpretation_unavailable", causeCode: "response_invalid" });
  });

  it("completes a local Chromium capture through broker and mocked visual Responses", () => repeatOnHostNetworkChange(async () => {
    const tlsFixture = createEphemeralHttpsFixture();
    const server = createServer({ key: tlsFixture.privateKey, cert: tlsFixture.certificate }, (_request, response) => {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end("<main><h1>Cookie choices</h1><button>Reject optional cookies</button><input value='fixture-input-canary'><iframe srcdoc='<p>fixture-frame-canary</p>'></iframe></main>");
    });
    let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
    let context: Awaited<ReturnType<Awaited<ReturnType<typeof chromium.launch>>["newContext"]>> | undefined;
    let cdp: CDPSession | undefined;
    let capturedUi: PublicAuditConsentUiCaptureV1 | undefined;
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const request = JSON.parse(String(init?.body)) as { input: Array<{ content: Array<{ type: string; text?: string; image_url?: string }> }> };
      const userContent = request.input[0]?.content ?? [];
      const payload = JSON.parse(userContent[0]?.text ?? "{}") as { nodes?: Array<{ role: string; text: string }> };
      const nodeIndex = payload.nodes?.findIndex(({ role, text }) => role === "button" && text === "Reject optional cookies") ?? -1;
      const modelOutput = JSON.stringify({
        policyVersion: "public-audit-consent-ui-interpretation-v1",
        bannerPresence: "visible",
        certainty: "confirmed",
        controls: [{ intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex, certainty: "confirmed" }],
      });
      return new Response(JSON.stringify({ status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: modelOutput }] }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("fixture_listener_invalid");
      browser = await chromium.launch({ headless: true, args: ["--ignore-certificate-errors"] });
      context = await browser.newContext({ ignoreHTTPSErrors: true });
      const page = await context.newPage();
      const initialUrl = `https://127.0.0.1:${address.port}/`;
      await page.goto(initialUrl, { waitUntil: "domcontentloaded" });
      cdp = await context.newCDPSession(page);
      const captureConsentUi = vi.fn(async ({ runId, phase }: { runId: string; phase: "before_consent" }) => {
        expect(runId).toBe("123e4567-e89b-42d3-a456-426614174000");
        expect(phase).toBe("before_consent");
        capturedUi = await capturePublicAuditConsentUiV1({
          page,
          session: {
            send: (method, params) => cdp!.send(method as never, params as never),
            on: (eventName, listener) => cdp!.on(eventName as never, listener as never),
            off: (eventName, listener) => cdp!.off(eventName as never, listener as never),
          } satisfies PublicAuditCdpSessionV1,
        });
        return capturedUi;
      });
      const visualClient = createPublicAuditLunaConsentUiResponsesClientV1({ apiKey: "fixture-only-key", reasoningEffort: "low", fetchImpl });
      const inspection = createPublicAuditLunaConsentUiInspectionV1({
        captureConsentUi,
        interpret: (captured, options) => visualClient.interpret(captured, options),
      });
      const analyze = vi.fn().mockResolvedValue(inspectResponse);
      const flow = createPublicAuditLunaConsentUiFlowV1({ analyze, inspectConsentUi: inspection });

      const result = await flow.execute(validRun(), PUBLIC_AUDIT_SOURCES_V2, new AbortController().signal);

      const observedButtonIndex = capturedUi?.nodes.findIndex(({ role, text }) => role === "button" && text === "Reject optional cookies");
      expect(result).toEqual({
        response: inspectResponse,
        consentUi: { status: "interpreted", interpretation: { ...interpretation, controls: [{ ...interpretation.controls[0], nodeIndex: observedButtonIndex }] } },
      });
      expect(analyze).toHaveBeenCalledOnce();
      expect(result.response.findings).toBe(inspectResponse.findings);
      expect(captureConsentUi).toHaveBeenCalledOnce();
      expect(fetchImpl).toHaveBeenCalledOnce();
      expect(page.url()).toBe(initialUrl);
      expect(await page.getByRole("button", { name: "Reject optional cookies", exact: true }).count()).toBe(1);
      expect(await page.locator("input").inputValue()).toBe("fixture-input-canary");
      const [, init] = fetchImpl.mock.calls[0] ?? [];
      const input = JSON.parse(String(init?.body)) as { input: Array<{ content: Array<{ type: string; image_url?: string }> }> };
      expect(input.input[0]?.content[1]).toMatchObject({ type: "input_image", image_url: expect.stringMatching(/^data:image\/png;base64,/u) });
      expect(JSON.stringify(result)).not.toContain("fixture-input-canary");
      await cdp.detach();
    } finally {
      await context?.close().catch(() => undefined);
      await browser?.close().catch(() => undefined);
      if (server.listening) await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }), 30_000);
});
