import { describe, expect, it, vi } from "vitest";
import { PublicAuditLunaResponsesErrorV1 } from "./public-audit-luna-responses-error-v1.js";
import { readPublicAuditLunaResponseV1 } from "./public-audit-luna-response-reader-v1.js";

const lunaJson = JSON.stringify({
  policyVersion: "public-audit-luna-response-v1",
  findings: [],
  toolRequest: null,
});

function response(text: string): Response {
  return new Response(JSON.stringify({
    status: "completed",
    output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }],
  }));
}

describe("public audit Luna response reader v1", () => {
  it("extracts JSON text from a completed assistant message", async () => {
    await expect(readPublicAuditLunaResponseV1(response(lunaJson), 256 * 1_024)).resolves.toEqual({
      policyVersion: "public-audit-luna-response-v1",
      findings: [],
      toolRequest: null,
    });
  });

  it.each([
    [new Response(JSON.stringify({ status: "incomplete", output: [] })), "response_incomplete"],
    [new Response(JSON.stringify({ status: "completed", output: [{ type: "function_call", call_id: "call-1" }] })), "response_invalid"],
    [new Response(JSON.stringify({ status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "refused" }] }] })), "model_refusal"],
    [response("{"), "response_invalid"],
    [new Response("not json"), "response_invalid"],
  ])("rejects unsafe or incomplete Responses output with a safe code", async (input, code) => {
    await expect(readPublicAuditLunaResponseV1(input, 256 * 1_024))
      .rejects.toMatchObject({ code });
  });

  it("leaves audit-contract validation to the Core response parser", async () => {
    await expect(readPublicAuditLunaResponseV1(
      response(lunaJson.replace("public-audit-luna-response-v1", "wrong-version")),
      256 * 1_024,
    )).resolves.toMatchObject({ policyVersion: "wrong-version" });
  });

  it("enforces declared and streamed byte limits", async () => {
    const declaredCancel = vi.fn();
    const declaredResponse = new Response(new ReadableStream<Uint8Array>({ start() {}, cancel: declaredCancel }), {
      headers: { "content-length": "5" },
    });
    await expect(readPublicAuditLunaResponseV1(declaredResponse, 4))
      .rejects.toMatchObject({ code: "response_too_large" });
    expect(declaredCancel).toHaveBeenCalled();

    const streamCancel = vi.fn();
    const streamedResponse = new Response(new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new TextEncoder().encode("12345")); },
      cancel: streamCancel,
    }));
    await expect(readPublicAuditLunaResponseV1(streamedResponse, 4))
      .rejects.toMatchObject({ code: "response_too_large" });
    expect(streamCancel).toHaveBeenCalled();
  });

  it("never forwards internal exceptions from a malformed envelope", async () => {
    const secret = "provider-private-content";
    const malformedResponse = new Response(secret);
    const error = await readPublicAuditLunaResponseV1(malformedResponse, 256 * 1_024)
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(PublicAuditLunaResponsesErrorV1);
    expect((error as Error).message).not.toContain(secret);
  });
});
