import { describe, expect, it } from "vitest";
import { PublicAuditV2TcfBitReader } from "./public-audit-v2-tcf-bit-reader.js";
import { publicAuditV2TcfSegmentToBits } from "./public-audit-v2-tcf-base64url.js";

function bitsOf(...values: [number, number][]): Uint8Array {
  const bits: number[] = [];
  for (const [value, width] of values) {
    for (let shift = width - 1; shift >= 0; shift -= 1) bits.push(Math.floor(value / 2 ** shift) % 2);
  }
  return Uint8Array.from(bits);
}

describe("PublicAuditV2TcfBitReader", () => {
  it("reads big-endian fields and keeps 36-bit values exact", () => {
    const reader = new PublicAuditV2TcfBitReader(bitsOf([5, 3], [2 ** 35 + 1, 36]));
    expect(reader.read(3, "a")).toEqual({ ok: true, value: 5 });
    expect(reader.read(36, "b")).toEqual({ ok: true, value: 2 ** 35 + 1 });
    expect(reader.remaining).toBe(0);
  });

  it("returns a truncated failure with the field name when the stream ends", () => {
    const reader = new PublicAuditV2TcfBitReader(bitsOf([1, 2]));
    expect(reader.read(3, "core.version")).toEqual({
      ok: false,
      failure: { status: "not_evaluable", reason: "truncated", field: "core.version" },
    });
  });

  it("reads two ISO letters from 6-bit codes and rejects codes above z", () => {
    expect(new PublicAuditV2TcfBitReader(bitsOf([4, 6], [18, 6])).readLetterPair("lang")).toEqual({ ok: true, value: "es" });
    expect(new PublicAuditV2TcfBitReader(bitsOf([26, 6], [0, 6])).readLetterPair("lang")).toMatchObject({
      ok: false,
      failure: { reason: "invalid_value", field: "lang" },
    });
  });

  it("accepts only zero padding of fewer than 24 bits at the end of a segment", () => {
    expect(new PublicAuditV2TcfBitReader(bitsOf([0, 4])).expectPaddingOnly("seg")).toEqual({ ok: true, value: true });
    expect(new PublicAuditV2TcfBitReader(bitsOf([0, 21])).expectPaddingOnly("seg")).toEqual({ ok: true, value: true });
    expect(new PublicAuditV2TcfBitReader(bitsOf([1, 1])).expectPaddingOnly("seg")).toMatchObject({
      ok: false,
      failure: { reason: "trailing_data" },
    });
    expect(new PublicAuditV2TcfBitReader(bitsOf([0, 24])).expectPaddingOnly("seg")).toMatchObject({
      ok: false,
      failure: { reason: "trailing_data" },
    });
  });
});

describe("publicAuditV2TcfSegmentToBits (base64url sin relleno)", () => {
  it("maps each character to 6 big-endian bits using the base64url alphabet", () => {
    expect(publicAuditV2TcfSegmentToBits("A", "s")).toEqual({ ok: true, value: Uint8Array.from([0, 0, 0, 0, 0, 0]) });
    expect(publicAuditV2TcfSegmentToBits("_-", "s")).toEqual({
      ok: true,
      value: Uint8Array.from([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]),
    });
  });

  it("rejects the standard base64 characters and padding", () => {
    for (const segment of ["+", "/", "=", "A=", "A B"]) {
      expect(publicAuditV2TcfSegmentToBits(segment, "s")).toMatchObject({
        ok: false,
        failure: { reason: "invalid_characters" },
      });
    }
  });

  it("rejects an empty segment", () => {
    expect(publicAuditV2TcfSegmentToBits("", "s")).toEqual({
      ok: false,
      failure: { status: "not_evaluable", reason: "empty_segment", field: "s" },
    });
  });
});
