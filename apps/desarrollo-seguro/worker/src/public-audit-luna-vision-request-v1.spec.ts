import { describe, expect, it } from "vitest";
import { parsePublicAuditLunaVisionInputV1 } from "@desarrolloseguro/core";
import { buildPublicAuditLunaVisionRequestBodyV1 } from "./public-audit-luna-vision-request-v1.js";
import { PUBLIC_AUDIT_LUNA_VISION_INSTRUCTIONS_V1 } from "./public-audit-luna-vision-instructions-v1.js";
import { LUNA_VISION_TEST_API_KEY, lunaVisionInputFor } from "./public-audit-luna-vision-transport-fixtures.js";

type RequestBody = { model: string; store: boolean; max_output_tokens: number; text: unknown; input: { content: { type: string; text?: string; image_url?: string }[] }[]; instructions: string };

function bodyFor(load: "load1" | "load2" = "load1"): RequestBody & Record<string, unknown> {
  const input = parsePublicAuditLunaVisionInputV1(lunaVisionInputFor(load));
  return JSON.parse(buildPublicAuditLunaVisionRequestBodyV1(input)) as RequestBody & Record<string, unknown>;
}

describe("buildPublicAuditLunaVisionRequestBodyV1", () => {
  it("sends one stateless request without tools, with store false and the output token cap", () => {
    const body = bodyFor();
    expect(body.model).toBe("gpt-6-luna");
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(1024);
    expect(body.text).toEqual({ format: { type: "json_object" } });
    expect(body).not.toHaveProperty("tools");
    expect(body).not.toHaveProperty("tool_choice");
    expect(body).not.toHaveProperty("previous_response_id");
    expect(body).not.toHaveProperty("conversation");
  });

  it("uses the static English instructions and carries the JSON format marker in the user message", () => {
    const body = bodyFor();
    expect(body.instructions).toBe(PUBLIC_AUDIT_LUNA_VISION_INSTRUCTIONS_V1);
    const [marker] = body.input[0].content;
    expect(marker.type).toBe("input_text");
    expect(JSON.parse(marker.text ?? "")).toMatchObject({
      outputFormat: "JSON",
      schemaVersion: "luna-vision-input-v1",
      criteriaVersion: "v1",
      viewport: "desktop_1350x940",
      captureIds: ["load1_dom_content_loaded", "load1_load_plus_2s", "load1_load_plus_5s"],
    });
  });

  it("sends the three images of one load in capture order, each preceded by its identifier", () => {
    const content = bodyFor("load2").input[0].content.slice(1);
    expect(content.map((part: { type: string }) => part.type)).toEqual([
      "input_text", "input_image", "input_text", "input_image", "input_text", "input_image",
    ]);
    expect(content.filter((part: { type: string }) => part.type === "input_text").map((part: { text?: string }) => part.text))
      .toEqual([
        "captureId: load2_dom_content_loaded",
        "captureId: load2_load_plus_2s",
        "captureId: load2_load_plus_5s",
      ]);
    for (const part of content.filter((item: { type: string }) => item.type === "input_image")) {
      expect(part.image_url).toMatch(/^data:image\/jpeg;base64,/u);
    }
  });

  it("never includes the API key, page data or other fields in the body", () => {
    const serialized = buildPublicAuditLunaVisionRequestBodyV1(
      parsePublicAuditLunaVisionInputV1(lunaVisionInputFor("load1")),
    );
    expect(serialized).not.toContain(LUNA_VISION_TEST_API_KEY);
    expect(Object.keys(bodyFor()).sort()).toEqual(
      ["input", "instructions", "max_output_tokens", "model", "store", "text"],
    );
  });
});
