import { describe, expect, it } from "vitest";
import {
  hasAsciiControlCharacter,
  isSafeDomainV5TargetPath,
  sanitizeDomainV5Scope,
} from "./domain-v5-scope-policy.js";

describe("sanitizeDomainV5Scope", () => {
  it("preserves one exact path including query and accepts the 2048-character limit", () => {
    const targetPath = `/${"a".repeat(2_047)}`;
    expect(sanitizeDomainV5Scope(["/job/opening?source=public&x=a%2Fb"]))
      .toEqual(["/job/opening?source=public&x=a%2Fb"]);
    expect(sanitizeDomainV5Scope([targetPath])).toEqual([targetPath]);
  });

  it.each([
    undefined,
    [],
    ["/", "/job"],
    [7],
    ["job/opening"],
    ["//other.example/path"],
    ["/job/opening#details"],
    ["/job\\opening"],
    ["/job\u0000opening"],
    [`/${"a".repeat(2_048)}`],
  ])("rejects unsafe or invalid scope %s", (scope) => {
    expect(() => sanitizeDomainV5Scope(scope)).toThrow("scan_scope_not_allowlisted");
  });
});

describe("isSafeDomainV5TargetPath", () => {
  it("applies the same bounded path rules without normalizing accepted input", () => {
    expect(isSafeDomainV5TargetPath("/job/opening?source=public")).toBe(true);
    expect(isSafeDomainV5TargetPath("/\u001fjob")).toBe(false);
    expect(isSafeDomainV5TargetPath("/job\u007f")).toBe(false);
  });
});

describe("hasAsciiControlCharacter", () => {
  it.each(["\u0000", "\u001f", "\u007f"])("detects ASCII control code %s", (character) => {
    expect(hasAsciiControlCharacter(`before${character}after`)).toBe(true);
  });

  it("does not classify ordinary Unicode characters as ASCII controls", () => {
    expect(hasAsciiControlCharacter("/empleo/mañana")).toBe(false);
  });
});
