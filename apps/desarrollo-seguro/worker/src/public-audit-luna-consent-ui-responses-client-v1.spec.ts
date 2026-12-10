import { describe, expect, it, vi } from "vitest";
import {
  createPublicAuditLunaConsentUiResponsesClientV1,
  type PublicAuditLunaConsentUiResponsesDependenciesV1,
} from "./public-audit-luna-consent-ui-responses-client-v1.js";
import type { PublicAuditConsentUiCaptureV1 } from "./public-audit-consent-ui-capture-v1.js";

const API_KEY = "sk-proj-never-log-this-test-key";
const capture: PublicAuditConsentUiCaptureV1 = {
  status: "complete",
  causeCode: null,
  phase: "before_consent",
  viewport: { width: 1280, height: 800 },
  screenshot: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]),
  nodes: [
    { role: "dialog", text: "Cookie preferences", states: {} },
    { role: "button", text: "Reject optional cookies", states: {} },
  ],
};

const validInterpretation = JSON.stringify({
  policyVersion: "public-audit-consent-ui-interpretation-v1",
  bannerPresence: "visible",
  certainty: "confirmed",
  controls: [{ intent: "reject_optional", role: "button", label: "Reject optional cookies", nodeIndex: 1, certainty: "confirmed" }],
});

function providerResponse(text: string, status = "completed"): Response {
  return new Response(JSON.stringify({
    status,
    output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }],
  }), { status: 200, headers: { "content-type": "application/json" } });
}

function makeClient(fetchImpl: typeof fetch, overrides: Partial<PublicAuditLunaConsentUiResponsesDependenciesV1> = {}) {
  return createPublicAuditLunaConsentUiResponsesClientV1({
    apiKey: API_KEY,
    reasoningEffort: "low",
    fetchImpl,
    ...overrides,
  });
}

describe("public audit Luna consent UI Responses client v1", () => {
  it("sends only the bounded initial consent image and tree to stateless Luna", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(validInterpretation));
    const client = makeClient(fetchImpl);

    const result = await client.interpret(capture);

    expect(result).toMatchObject({ bannerPresence: "visible", controls: [{ intent: "reject_optional" }] });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${API_KEY}`);
    const request = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const format = (request.text as { format: Record<string, unknown> }).format;
    expect(request).toMatchObject({
      model: "gpt-6-luna",
      store: false,
      max_output_tokens: 1024,
      text: { format: { type: "json_schema", name: "public_audit_consent_ui_interpretation_v1", strict: true } },
    });
    expect(format.schema).toMatchObject({
      additionalProperties: false,
      properties: { bannerPresence: { enum: ["visible", "not_visible", "indeterminate"] } },
    });
    expect(request).not.toHaveProperty("tools");
    expect(request).not.toHaveProperty("previous_response_id");
    const content = ((request.input as Array<{ content: unknown[] }>)[0]?.content ?? []) as Array<Record<string, unknown>>;
    expect(content[0]).toMatchObject({ type: "input_text" });
    expect(String(content[0]?.text)).toContain("Cookie preferences");
    expect(String(content[0]?.text)).toContain('"outputFormat":"JSON"');
    expect(String(content[0]?.text)).not.toContain("example.org");
    expect(content[1]).toMatchObject({ type: "input_image", detail: "high", image_url: "data:image/png;base64,iVBORw0KGgoBAg==" });
    expect(JSON.stringify(request)).not.toContain("sk-proj-never-log-this-test-key");
  });

  it("asks Luna to classify withdrawal controls only for an accepted post-reload capture", async () => {
    const acceptedCapture: PublicAuditConsentUiCaptureV1 = {
      ...capture,
      phase: "accepted",
      nodes: [{ role: "button", text: "Withdraw consent", states: { disabled: false } }],
    };
    const response = JSON.stringify({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "visible",
      certainty: "confirmed",
      controls: [{ intent: "withdraw", role: "button", label: "Withdraw consent", nodeIndex: 0, certainty: "confirmed" }],
    });
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(response));

    await expect(makeClient(fetchImpl).interpret(acceptedCapture)).resolves.toMatchObject({
      controls: [{ intent: "withdraw", label: "Withdraw consent" }],
    });
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    const request = JSON.parse(String(init?.body)) as { instructions: string; input: Array<{ content: Array<{ text?: string }> }> };
    expect(request.instructions).toContain("after an acceptance action and page reload");
    expect(request.instructions).toContain("A banner need not be visible");
    expect(request.instructions).toContain("Do not infer legal compliance");
    expect(request.input[0]?.content[0]?.text).toContain('"phase":"accepted"');
  });

  it("retains visibility only for checkbox and switch state evidence sent to Luna", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(JSON.stringify({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "visible",
      certainty: "confirmed",
      controls: [],
    })));
    const captureWithVisibleToggle: PublicAuditConsentUiCaptureV1 = {
      ...capture,
      nodes: [
        { role: "checkbox", text: "Google Analytics", states: { checked: false, visible: true } },
        { role: "switch", text: "Marketing cookies", states: { checked: true, visible: false } },
      ],
    };

    await makeClient(fetchImpl).interpret(captureWithVisibleToggle);

    const [, init] = fetchImpl.mock.calls[0] ?? [];
    const request = JSON.parse(String(init?.body)) as { input: Array<{ content: Array<{ text?: string }> }> };
    expect(request.input[0]?.content[0]?.text).toContain('"visible":true');
    expect(request.input[0]?.content[0]?.text).toContain('"visible":false');
  });

  it("rejects visibility state on non-toggle roles before provider request", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const captureWithVisibleButton = {
      ...capture,
      nodes: [{ role: "button", text: "Accept", states: { visible: true } }],
    };

    await expect(makeClient(fetchImpl).interpret(captureWithVisibleButton as unknown as PublicAuditConsentUiCaptureV1))
      .rejects.toMatchObject({ code: "input_invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects toggle nodes without a visibility measurement before provider request", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const captureWithoutVisibility = {
      ...capture,
      nodes: [{ role: "checkbox", text: "Google Analytics", states: { checked: false } }],
    };

    await expect(makeClient(fetchImpl).interpret(captureWithoutVisibility as unknown as PublicAuditConsentUiCaptureV1))
      .rejects.toMatchObject({ code: "input_invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([
    ["missing image", { ...capture, screenshot: null }],
    ["unknown phase", { ...capture, phase: "withdrawn" }],
    ["incomplete capture", { ...capture, status: "incomplete" }],
    ["incorrect PNG signature", { ...capture, screenshot: new Uint8Array([1, 2, 3]) }],
    ["oversized PNG", { ...capture, screenshot: new Uint8Array(512 * 1024 + 1) }],
    ["oversized semantic tree", { ...capture, nodes: Array.from({ length: 40 }, () => ({ role: "text", text: "x".repeat(512), states: {} })) }],
  ])("rejects %s before provider request", async (_label, invalidCapture) => {
    const fetchImpl = vi.fn<typeof fetch>();
    const client = makeClient(fetchImpl);
    await expect(client.interpret(invalidCapture as unknown as PublicAuditConsentUiCaptureV1))
      .rejects.toMatchObject({ code: "input_invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a response bound to another node and a schema extension", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(JSON.stringify({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "visible",
      certainty: "confirmed",
      controls: [{ intent: "accept_all", role: "button", label: "Accept all", nodeIndex: 1, certainty: "confirmed" }],
    })));
    await expect(makeClient(fetchImpl).interpret(capture)).rejects.toMatchObject({ code: "response_invalid" });
  });

  it("strips URLs from accessible text before transmission", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(JSON.stringify({
      policyVersion: "public-audit-consent-ui-interpretation-v1",
      bannerPresence: "visible",
      certainty: "confirmed",
      controls: [],
    })));
    const captureWithUrl = { ...capture, nodes: [{ role: "link", text: "privacy.example/path?token=screen-secret", states: {} }] };
    await makeClient(fetchImpl).interpret(captureWithUrl);
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(init?.body)).not.toContain("screen-secret");
    expect(String(init?.body)).not.toContain("privacy.example");
  });

  it("classifies cancellation, refusal, partial, HTTP and transport failures without leaking data", async () => {
    const controller = new AbortController();
    controller.abort();
    const cancelledClient = makeClient(vi.fn<typeof fetch>());
    await expect(cancelledClient.interpret(capture, { signal: controller.signal })).rejects.toMatchObject({ code: "cancelled" });

    const refusedClient = makeClient(vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "private refusal" }] }],
    }))));
    await expect(refusedClient.interpret(capture)).rejects.toMatchObject({ code: "model_refusal" });

    const partialClient = makeClient(vi.fn<typeof fetch>().mockResolvedValue(providerResponse(validInterpretation, "incomplete")));
    await expect(partialClient.interpret(capture)).rejects.toMatchObject({ code: "response_incomplete" });

    const errorClient = makeClient(vi.fn<typeof fetch>().mockResolvedValue(new Response("private provider canary", { status: 429 })));
    const error = await errorClient.interpret(capture).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "provider_http", status: 429 });
    expect(JSON.stringify(error)).not.toContain("private provider canary");

    const transportClient = makeClient(vi.fn<typeof fetch>().mockRejectedValue(new Error(API_KEY)));
    const transportError = await transportClient.interpret(capture).catch((caught: unknown) => caught);
    expect(transportError).toMatchObject({ code: "transport" });
    expect(JSON.stringify(transportError)).not.toContain(API_KEY);
  });

  it("forwards cancellation during the request and enforces the timeout", async () => {
    const caller = new AbortController();
    const cancelFetch = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      caller.abort();
      if (init?.signal?.aborted) throw new Error("request aborted");
      await new Promise<void>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("request aborted")), { once: true });
      });
      return providerResponse(validInterpretation);
    });
    await expect(makeClient(cancelFetch).interpret(capture, { signal: caller.signal }))
      .rejects.toMatchObject({ code: "cancelled" });

    const timeoutFetch = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      await new Promise<void>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("request aborted")), { once: true });
      });
      return providerResponse(validInterpretation);
    });
    await expect(makeClient(timeoutFetch, { timeoutMs: 5 }).interpret(capture))
      .rejects.toMatchObject({ code: "timeout" });
  });
});
