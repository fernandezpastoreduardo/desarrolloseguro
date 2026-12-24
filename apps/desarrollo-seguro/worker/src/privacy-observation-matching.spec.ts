import { describe, expect, it } from "vitest";
import { isCleanText, isSafeHostname, normalizeHostname } from "./privacy-observation-matching.js";

describe("isSafeHostname", () => {
  it.each(["example.org", "a.b.c.example.org", "xn--bcher-kva.de", "localhost", "a", "EXAMPLE.org", "example.org."])(
    "accepts %j",
    (value) => expect(isSafeHostname(value)).toBe(true),
  );

  it.each([
    "", ".", "..", "a..b.org", "-a.org", "a-.org", "under_score.org", "exa mple.org", "example.org/x",
    "example.org:443", "a".repeat(64) + ".org",
  ])("rejects %j", (value) => expect(isSafeHostname(value)).toBe(false));

  it("rejects names longer than 253 characters after trimming dots, and accepts 253", () => {
    const label = "a".repeat(63);
    const at253 = [label, label, label, "a".repeat(61)].join(".");
    expect(at253.length).toBe(253);
    expect(isSafeHostname(at253)).toBe(true);
    expect(isSafeHostname(`${at253}a`)).toBe(false);
    expect(isSafeHostname(`.${at253}.`)).toBe(true);
  });
});

describe("normalizeHostname", () => {
  it("lowercases and strips every leading and trailing dot", () => {
    expect(normalizeHostname(".Example.ORG..")).toBe("example.org");
    expect(normalizeHostname("...a.b...")).toBe("a.b");
  });

  it("keeps inner dots and returns an empty string for dots only", () => {
    expect(normalizeHostname("a..b")).toBe("a..b");
    expect(normalizeHostname("...")).toBe("");
  });
});

describe("isCleanText", () => {
  it("accepts printable text, including accents and spaces", () => {
    expect(isCleanText("Política de cookies — ñ")).toBe(true);
  });

  it.each([["tab", "a\tb"], ["newline", "a\nb"], ["carriage return", "a\rb"], ["NUL", "a\u0000b"], ["DEL", "a\u007fb"], ["unit separator", "a\u001fb"]])(
    "rejects control characters (%s)",
    (_name, value) => expect(isCleanText(value)).toBe(false),
  );

  it("accepts the empty string", () => {
    expect(isCleanText("")).toBe(true);
  });
});
