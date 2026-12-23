import { describe, expect, it } from "vitest";
import { describeNonJsonResponse, isPublicAuditV2ResponseShape } from "./public-audit-v2-browser-response-shape.js";

describe("describeNonJsonResponse", () => {
  it("describes an empty answer without any content", () => {
    expect(describeNonJsonResponse("")).toEqual({
      bytes: 0, lines: 0, nonJsonLines: 0, firstInvalidPosition: null, firstInvalidCharCode: null, empty: true,
    });
  });

  it("reports the first invalid character position in the whole text and its code", () => {
    const text = '{"a":1}\n{"b":2} x';
    const shape = describeNonJsonResponse(text);
    expect(shape.empty).toBe(false);
    expect(shape.lines).toBe(2);
    expect(shape.nonJsonLines).toBe(1);
    expect(shape.bytes).toBe(Buffer.byteLength(text, "utf8"));
    // La línea inválida empieza en 8; el carácter inválido está en su posición 8 => 16 en el texto completo.
    expect(shape.firstInvalidPosition).toBe(16);
    expect(shape.firstInvalidCharCode).toBe("x".charCodeAt(0));
  });

  it("leaves the position null when the parser does not report one", () => {
    const shape = describeNonJsonResponse('{"ok":');
    expect(shape.nonJsonLines).toBe(1);
    expect(shape.firstInvalidPosition).toBeNull();
    expect(shape.firstInvalidCharCode).toBeNull();
  });

  it("counts UTF-8 bytes, not characters", () => {
    const text = "{\"x\":\"ñ\"}\n[";
    expect(describeNonJsonResponse(text).bytes).toBe(Buffer.byteLength(text, "utf8"));
  });

  it("counts every non-empty line that is not JSON by itself", () => {
    const shape = describeNonJsonResponse('{"a":1}\nnot json\n\n{"b":2}\n{broken\n');
    expect(shape.lines).toBe(4);
    expect(shape.nonJsonLines).toBe(2);
  });

  it("keeps a valid JSON document with trailing newline as zero invalid lines", () => {
    const shape = describeNonJsonResponse('{"a":1}\n');
    expect(shape.nonJsonLines).toBe(0);
    expect(shape.firstInvalidPosition).toBeNull();
    expect(shape.firstInvalidCharCode).toBeNull();
  });

  it("never copies response characters into the shape", () => {
    const secret = "https://secret.example/token=SECRET";
    const shape = describeNonJsonResponse(`${secret}\n`);
    expect(JSON.stringify(shape)).not.toContain("secret");
    expect(JSON.stringify(shape)).not.toContain("token");
  });
});

describe("isPublicAuditV2ResponseShape", () => {
  const valid = { bytes: 3, lines: 1, nonJsonLines: 1, firstInvalidPosition: 0, firstInvalidCharCode: 110, empty: false };

  it("accepts the exact keys with non-negative integers or null", () => {
    expect(isPublicAuditV2ResponseShape(valid)).toBe(true);
    expect(isPublicAuditV2ResponseShape({ ...valid, firstInvalidPosition: null, firstInvalidCharCode: null })).toBe(true);
  });

  it("rejects extra keys, missing keys, negative numbers, fractions and wrong types", () => {
    expect(isPublicAuditV2ResponseShape({ ...valid, text: "x" })).toBe(false);
    expect(isPublicAuditV2ResponseShape({ ...valid, bytes: undefined })).toBe(false);
    expect(isPublicAuditV2ResponseShape({ ...valid, bytes: -1 })).toBe(false);
    expect(isPublicAuditV2ResponseShape({ ...valid, lines: 1.5 })).toBe(false);
    expect(isPublicAuditV2ResponseShape({ ...valid, empty: "yes" })).toBe(false);
    expect(isPublicAuditV2ResponseShape(null)).toBe(false);
  });
});
