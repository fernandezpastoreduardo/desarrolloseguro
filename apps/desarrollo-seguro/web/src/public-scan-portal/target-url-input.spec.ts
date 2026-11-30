import { describe, expect, it } from "vitest";
import { addDefaultHttpsScheme } from "./target-url-input.js";

describe("addDefaultHttpsScheme", () => {
  it.each([
    ["", ""],
    ["   ", "   "],
    ["\t\n", "\t\n"],
    ["https://example.com", "https://example.com"],
    ["HTTPS://EXAMPLE.com/path?x=1", "HTTPS://EXAMPLE.com/path?x=1"],
    ["http://example.com", "http://example.com"],
    ["ftp://example.com/file", "ftp://example.com/file"],
    ["custom+scheme://example.com/path", "custom+scheme://example.com/path"],
    ["http:example.com", "http:example.com"],
    ["https:example.com", "https:example.com"],
    ["example.com", "https://example.com"],
    ["example.com/legal/privacy", "https://example.com/legal/privacy"],
    ["example.com/path?lang=es&campaign=x", "https://example.com/path?lang=es&campaign=x"],
  ])("preserves current normalization for %j", (input, expected) => {
    expect(addDefaultHttpsScheme(input)).toBe(expected);
  });
});
