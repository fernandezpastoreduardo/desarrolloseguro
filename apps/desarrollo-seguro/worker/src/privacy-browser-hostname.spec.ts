import { describe, expect, it } from "vitest";
import { safeHostname } from "./privacy-browser-hostname.js";

describe("safeHostname", () => {
  it("normalizes an HTTP(S) hostname", () => {
    expect(safeHostname("https://WWW.Example.com:8443/path?q=1")).toBe("www.example.com");
    expect(safeHostname("http://Example.com/")).toBe("example.com");
  });

  it("rejects malformed, relative, and non-HTTP(S) URLs", () => {
    for (const value of ["", "/relative", "javascript:alert(1)", "file:///tmp/x", "ftp://example.com/"]) {
      expect(safeHostname(value)).toBeNull();
    }
  });
});
