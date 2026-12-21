import { describe, expect, it } from "vitest";
import * as core from "./index.js";
import { parsePublicAuditLunaVisionInputV1 } from "./public-audit-luna-vision-input-parser-v1.js";
import { PublicAuditLunaVisionContractError } from "./public-audit-luna-vision-primitives-v1.js";
import {
  jpegDataUrl,
  lunaVisionInputFixture,
  syntheticJpeg,
} from "./public-audit-luna-vision-test-support.js";

const MAX_BYTES = 512 * 1024;

function withCaptures(captures: unknown[]): Record<string, unknown> {
  return { ...lunaVisionInputFixture("load1"), captures };
}

function codeOf(input: unknown): string {
  try {
    parsePublicAuditLunaVisionInputV1(input);
  } catch (error) {
    if (error instanceof PublicAuditLunaVisionContractError) return error.code;
    throw error;
  }
  return "accepted";
}

describe("core exports for the Luna vision input contract", () => {
  it("exposes the input parser from the index", () => {
    expect(core.parsePublicAuditLunaVisionInputV1).toBe(parsePublicAuditLunaVisionInputV1);
  });
});

describe("public audit Luna vision input contract v1", () => {
  it("accepts the three captures of one load in instant order", () => {
    const parsed = parsePublicAuditLunaVisionInputV1(lunaVisionInputFixture("load1"));
    expect(parsed.captures.map((capture) => capture.captureId)).toEqual([
      "load1_dom_content_loaded",
      "load1_load_plus_2s",
      "load1_load_plus_5s",
    ]);
    expect(parsed).toEqual(lunaVisionInputFixture("load1"));
  });

  it("accepts the second load with its own identifiers", () => {
    const parsed = parsePublicAuditLunaVisionInputV1(lunaVisionInputFixture("load2"));
    expect(parsed.captures[0].captureId).toBe("load2_dom_content_loaded");
  });

  it("returns only the contract fields, without extra data", () => {
    const parsed = parsePublicAuditLunaVisionInputV1(lunaVisionInputFixture("load1"));
    expect(Object.keys(parsed).sort()).toEqual(["captures", "criteriaVersion", "schemaVersion", "viewport"]);
    expect(Object.keys(parsed.captures[0]).sort()).toEqual(["captureId", "imageJpeg"]);
  });

  it("rejects a list that is not exactly three captures", () => {
    const [first, second, third] = lunaVisionInputFixture("load1").captures as Record<string, unknown>[];
    expect(codeOf(withCaptures([first, second]))).toBe("luna_vision_input_capture_count");
    expect(codeOf(withCaptures([first, second, third, third]))).toBe("luna_vision_input_capture_count");
  });

  it("rejects an unknown capture identifier", () => {
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[1].captureId = "load1_load_plus_10s";
    expect(codeOf(input)).toBe("luna_vision_input_capture_id");
  });

  it("rejects captures that mix two loads", () => {
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[1].captureId = "load2_load_plus_2s";
    expect(codeOf(input)).toBe("luna_vision_input_mixed_loads");
  });

  it("rejects captures out of instant order", () => {
    const input = lunaVisionInputFixture("load1");
    const captures = input.captures as Record<string, unknown>[];
    input.captures = [captures[1], captures[0], captures[2]];
    expect(codeOf(input)).toBe("luna_vision_input_capture_order");
  });

  it("rejects extra or missing keys at both levels", () => {
    expect(codeOf({ ...lunaVisionInputFixture("load1"), note: "texto libre" })).toBe("luna_vision_input_shape");
    const { criteriaVersion: _omitted, ...missing } = lunaVisionInputFixture("load1");
    void _omitted;
    expect(codeOf(missing)).toBe("luna_vision_input_shape");
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[0].url = "https://example.invalid/";
    expect(codeOf(input)).toBe("luna_vision_input_capture_shape");
  });

  it("rejects an unknown schema, viewport or malformed criteria version", () => {
    expect(codeOf({ ...lunaVisionInputFixture("load1"), schemaVersion: "luna-vision-input-v2" }))
      .toBe("luna_vision_input_schema");
    expect(codeOf({ ...lunaVisionInputFixture("load1"), viewport: "mobile_390x844" }))
      .toBe("luna_vision_input_viewport");
    for (const criteriaVersion of ["1", "v0", "v01", "V1", ""]) {
      expect(codeOf({ ...lunaVisionInputFixture("load1"), criteriaVersion })).toBe("luna_vision_input_criteria_version");
    }
  });

  it("rejects a PNG or any other data URL instead of a JPEG", () => {
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[0].imageJpeg = "data:image/png;base64,iVBORw0KGgo=";
    expect(codeOf(input)).toBe("luna_vision_input_jpeg_format");
  });

  it("rejects non-canonical base64, such as whitespace or an invalid length", () => {
    const valid = jpegDataUrl();
    const withSpace = lunaVisionInputFixture("load1");
    (withSpace.captures as Record<string, unknown>[])[0].imageJpeg = valid.replace("base64,", "base64,\n");
    expect(codeOf(withSpace)).toBe("luna_vision_input_jpeg_format");
    const badLength = lunaVisionInputFixture("load1");
    (badLength.captures as Record<string, unknown>[])[0].imageJpeg = `${valid}A`;
    expect(codeOf(badLength)).toBe("luna_vision_input_jpeg_format");
  });

  it("rejects a JPEG whose signature is wrong", () => {
    const bytes = syntheticJpeg(1024, 713);
    bytes[0] = 0x00;
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[0].imageJpeg = `data:image/jpeg;base64,${bytes.toString("base64")}`;
    expect(codeOf(input)).toBe("luna_vision_input_jpeg_signature");
  });

  it("rejects a JPEG whose dimensions are outside the approved range", () => {
    const wide = lunaVisionInputFixture("load1");
    (wide.captures as Record<string, unknown>[])[2].imageJpeg = jpegDataUrl(1350, 940);
    expect(codeOf(wide)).toBe("luna_vision_input_jpeg_dimensions");
    const tall = lunaVisionInputFixture("load1");
    (tall.captures as Record<string, unknown>[])[2].imageJpeg = jpegDataUrl(1024, 940);
    expect(codeOf(tall)).toBe("luna_vision_input_jpeg_dimensions");
  });

  it("accepts a JPEG exactly at the 512 KiB limit and rejects one byte more", () => {
    const atLimit = lunaVisionInputFixture("load1");
    (atLimit.captures as Record<string, unknown>[])[0].imageJpeg = jpegDataUrl(1024, 713, MAX_BYTES);
    expect(codeOf(atLimit)).toBe("accepted");
    const overLimit = lunaVisionInputFixture("load1");
    (overLimit.captures as Record<string, unknown>[])[0].imageJpeg = jpegDataUrl(1024, 713, MAX_BYTES + 1);
    expect(codeOf(overLimit)).toBe("luna_vision_input_jpeg_size");
  });

  it("rejects a JPEG without a frame marker", () => {
    const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[0].imageJpeg = `data:image/jpeg;base64,${bytes.toString("base64")}`;
    expect(codeOf(input)).toBe("luna_vision_input_jpeg_structure");
  });

  it("rejects a non-string image without leaking its value in the error", () => {
    const input = lunaVisionInputFixture("load1");
    (input.captures as Record<string, unknown>[])[0].imageJpeg = 12345;
    expect(codeOf(input)).toBe("luna_vision_input_jpeg_format");
    expect(String(codeOf(input))).not.toContain("12345");
  });
});
