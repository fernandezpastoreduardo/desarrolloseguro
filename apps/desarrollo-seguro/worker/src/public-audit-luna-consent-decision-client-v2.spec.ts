import { describe, expect, it, vi } from "vitest";
import { createPublicAuditLunaConsentDecisionClientV2 } from "./public-audit-luna-consent-decision-client-v2.js";

const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);
const PROMPT = {
  schemaVersion: "public-audit-consent-prompt-v1" as const,
  promptId: "123e4567-e89b-42d3-a456-426614174000",
  requiredIntent: "reject_all" as const,
  imageAvailable: true,
  width: 800,
  height: 600,
  controls: [{ controlRef: "c1", role: "button" as const, name: "Reject all", visible: true as const, enabled: true }],
};
const OUTPUT = { bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "c1" };

function client(overrides: Partial<Parameters<typeof createPublicAuditLunaConsentDecisionClientV2>[0]> = {}) {
  const fetchImpl = vi.fn(async () => response(OUTPUT));
  const reserve = vi.fn();
  const value = createPublicAuditLunaConsentDecisionClientV2({
    apiKey: "secret-api-key",
    reasoningEffort: "low",
    reserve,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    ...overrides,
  });
  return { value, fetchImpl: overrides.fetchImpl ?? fetchImpl, reserve: overrides.reserve ?? reserve };
}

function response(output: unknown): Response {
  const body = JSON.stringify({
    status: "completed",
    output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(output) }] }],
  });
  return new Response(body, { status: 200, headers: { "content-type": "application/json" } });
}

describe("public-audit-luna-consent-decision-client-v2", () => {
  it("sends one stateless structured vision request and returns the exact decision", async () => {
    const { value, fetchImpl, reserve } = client();
    await expect(value.interpret(PROMPT, PNG, { signal: new AbortController().signal, deadlineAt: 100, now: () => 1 }))
      .resolves.toEqual({
        promptId: PROMPT.promptId, bannerStatus: "confirmed", intent: "reject_all", certainty: "confirmed", controlRef: "c1",
      });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = (fetchImpl as ReturnType<typeof vi.fn>).mock.calls[0]! as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    const headers = init?.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer secret-api-key");
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: "gpt-6-luna", store: false, max_output_tokens: 512,
      reasoning: { effort: "low" }, text: { format: { type: "json_schema", strict: true, name: "public_audit_consent_decision_v2" } },
    });
    expect(body.tools).toBeUndefined();
    expect(body.input[0].content[0].type).toBe("input_text");
    expect(body.input[0].content[1]).toMatchObject({ type: "input_image", detail: "high" });
    expect(body.input[0].content[1].image_url).toBe(`data:image/png;base64,${Buffer.from(PNG).toString("base64")}`);
    expect(reserve).toHaveBeenCalled();
    expect(String(init?.body)).not.toContain("secret-api-key");
  });

  it("reserves conservative memory bounds before building the request and reading the response", async () => {
    const reserve = vi.fn();
    const fetchImpl = vi.fn(async () => response(OUTPUT));
    const { value } = client({ reserve, fetchImpl: fetchImpl as unknown as typeof fetch });
    await value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 });
    expect(reserve.mock.calls[0]![0]).toBeGreaterThanOrEqual(PNG.byteLength * 12);
    expect(reserve.mock.calls[1]![0]).toBe(64 * 1_024 * 64);
  });

  it("fails closed on missing image, invalid PNG, or malformed prompt before network", async () => {
    const { value, fetchImpl } = client();
    await expect(value.interpret({ ...PROMPT, imageAvailable: false }, PNG, { deadlineAt: 100, now: () => 1 }))
      .resolves.toMatchObject({ intent: "none", certainty: "uncertain", controlRef: null });
    await expect(value.interpret(PROMPT, new Uint8Array([0, 1, 2]), { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "input_invalid" });
    await expect(value.interpret({ ...PROMPT, controls: [{ ...PROMPT.controls[0], selector: "#unsafe" }] }, PNG,
      { deadlineAt: 100, now: () => 1 })).rejects.toMatchObject({ code: "input_invalid" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("normalizes uncertain, mismatched and unlisted decisions to no action", async () => {
    for (const output of [
      { ...OUTPUT, certainty: "uncertain" },
      { ...OUTPUT, intent: "accept_all" },
      { ...OUTPUT, controlRef: "stale" },
      { ...OUTPUT, bannerStatus: "not_found" },
    ]) {
      const { value } = client({ fetchImpl: vi.fn(async () => response(output)) as unknown as typeof fetch });
      await expect(value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 })).resolves.toMatchObject({
        promptId: PROMPT.promptId, intent: "none", certainty: "uncertain", controlRef: null,
      });
    }
  });

  it("rejects malformed or oversized responses and never retries", async () => {
    const malformed = client({ fetchImpl: vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch });
    await expect(malformed.value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "response_invalid" });
    expect(malformed.fetchImpl).toHaveBeenCalledTimes(1);
    const refusalBody = JSON.stringify({ status: "completed", output: [{
      type: "message", role: "assistant", content: [{ type: "refusal", refusal: "Cannot classify" }],
    }] });
    const refused = client({ fetchImpl: vi.fn(async () => new Response(refusalBody, { status: 200 })) as unknown as typeof fetch });
    await expect(refused.value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "model_refusal" });
    const oversized = client({ fetchImpl: vi.fn(async () => new Response("x".repeat(65 * 1_024), {
      status: 200, headers: { "content-length": String(65 * 1_024) },
    })) as unknown as typeof fetch });
    await expect(oversized.value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "response_too_large" });
    expect(oversized.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects unexpected response item and content types", async () => {
    for (const output of [
      [{ type: "function_call", call_id: "call_1", name: "unexpected", arguments: "{}" }],
      [{ type: "message", role: "assistant", content: [{ type: "image_generation_call" }] }],
      [
        { type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(OUTPUT) }] },
        { type: "message", role: "assistant", content: [] },
      ],
    ]) {
      const body = JSON.stringify({ status: "completed", output });
      const { value } = client({ fetchImpl: vi.fn(async () => new Response(body, { status: 200 })) as unknown as typeof fetch });
      await expect(value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
        .rejects.toMatchObject({ code: "response_invalid" });
    }
  });

  it("maps provider, abort, deadline and quota failures to safe errors", async () => {
    const http = client({ fetchImpl: vi.fn(async () => new Response("", { status: 429 })) as unknown as typeof fetch });
    await expect(http.value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "provider_http" });
    const controller = new AbortController();
    controller.abort();
    const aborted = client();
    await expect(aborted.value.interpret(PROMPT, PNG, { signal: controller.signal, deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "cancelled" });
    const expired = client();
    await expect(expired.value.interpret(PROMPT, PNG, { deadlineAt: 1, now: () => 1 }))
      .rejects.toMatchObject({ code: "timeout" });
    const overBudget = client({ reserve: () => { throw new Error("capture_budget_exceeded"); } });
    await expect(overBudget.value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "capture_budget_exceeded" });
    expect(http.fetchImpl).toHaveBeenCalledTimes(1);
    expect(aborted.fetchImpl).not.toHaveBeenCalled();
    expect(expired.fetchImpl).not.toHaveBeenCalled();
  });

  it("cancels a hanging request at its configured timeout without retry", async () => {
    const fetchImpl = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    const { value } = client({ timeoutMs: 1, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(value.interpret(PROMPT, PNG, { deadlineAt: 100, now: () => 1 }))
      .rejects.toMatchObject({ code: "timeout" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
