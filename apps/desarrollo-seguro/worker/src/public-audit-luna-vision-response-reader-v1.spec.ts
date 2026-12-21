import { describe, expect, it } from "vitest";
import { readPublicAuditLunaVisionCapturesV1 } from "./public-audit-luna-vision-response-reader-v1.js";
import { PublicAuditLunaVisionCallFailureV1 } from "./public-audit-luna-vision-call-failure-v1.js";
import {
  jsonResponse,
  lunaVisionModelTextFor,
  responsesEnvelope,
} from "./public-audit-luna-vision-transport-fixtures.js";

async function codeOf(response: Response, maxBytes?: number): Promise<string> {
  try {
    await readPublicAuditLunaVisionCapturesV1(response, "load1", maxBytes);
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionCallFailureV1) return error.failureCode;
    throw error;
  }
  return "accepted";
}

const VALID_TEXT = lunaVisionModelTextFor("load1");

describe("readPublicAuditLunaVisionCapturesV1", () => {
  it("returns the three validated capture outputs of the load in order", async () => {
    const captures = await readPublicAuditLunaVisionCapturesV1(jsonResponse(responsesEnvelope(VALID_TEXT)), "load1");
    expect(captures.map((capture) => capture.captureId)).toEqual([
      "load1_dom_content_loaded",
      "load1_load_plus_2s",
      "load1_load_plus_5s",
    ]);
    expect(captures.every((capture) => capture.state === "absent")).toBe(true);
  });

  it("classifies a model refusal as refusal", async () => {
    const envelope = responsesEnvelope("", {
      output: [{ type: "message", role: "assistant", content: [{ type: "refusal", refusal: "no" }] }],
    });
    expect(await codeOf(jsonResponse(envelope))).toBe("refusal");
  });

  it.each([
    ["a different model", responsesEnvelope(VALID_TEXT, { model: "other-model" })],
    ["an incomplete status", responsesEnvelope(VALID_TEXT, { status: "incomplete" })],
    ["a missing output array", { model: "gpt-6-luna", status: "completed" }],
    ["a tool call item", { model: "gpt-6-luna", status: "completed", output: [{ type: "web_search_call" }] }],
    ["an unknown content type", responsesEnvelope("", {
      output: [{ type: "message", role: "assistant", content: [{ type: "output_image", text: "x" }] }],
    })],
    ["two text parts", responsesEnvelope("", {
      output: [{
        type: "message",
        role: "assistant",
        content: [{ type: "output_text", text: VALID_TEXT }, { type: "output_text", text: VALID_TEXT }],
      }],
    })],
  ])("rejects %s as invalid_response", async (_label, envelope) => {
    expect(await codeOf(jsonResponse(envelope))).toBe("invalid_response");
  });

  it.each([
    ["malformed JSON in the envelope", new Response("{not json", { status: 200 })],
    ["malformed JSON in the model text", jsonResponse(responsesEnvelope("{broken"))],
    ["a top-level array instead of the captures object", jsonResponse(responsesEnvelope("[]"))],
    ["an extra key beside captures", jsonResponse(responsesEnvelope(JSON.stringify({
      captures: JSON.parse(VALID_TEXT).captures,
      confidence: 0.9,
    })))],
    ["a capture out of order", jsonResponse(responsesEnvelope(JSON.stringify({
      captures: [...JSON.parse(VALID_TEXT).captures].reverse(),
    })))],
    ["a reasonCode outside the closed list", jsonResponse(responsesEnvelope(JSON.stringify({
      captures: JSON.parse(VALID_TEXT).captures.map((capture: Record<string, unknown>) => ({
        ...capture,
        reasonCode: "free_text_reason",
      })),
    })))],
  ])("rejects %s as invalid_response", async (_label, response) => {
    expect(await codeOf(response)).toBe("invalid_response");
  });

  it("rejects a body larger than the bound as invalid_response", async () => {
    expect(await codeOf(jsonResponse(responsesEnvelope(VALID_TEXT)), 64)).toBe("invalid_response");
  });
});
