import { describe, expect, it } from "vitest";
import { assertCanonicalScanHostname, ScanHostnameError } from "./scan-hostname.js";

describe("assertCanonicalScanHostname", () => {
  it.each(["example.net", "www.desarrolloseguro.org", "xn--maana-pta.es", "a-b.example.co"])(
    "accepts the canonical hostname %s and returns it unchanged",
    (hostname) => {
      expect(assertCanonicalScanHostname(hostname)).toBe(hostname);
    },
  );

  it.each([
    ["uppercase", "Example.NET"],
    ["surrounding spaces", " example.net "],
    ["trailing dot", "example.net."],
    ["unicode label", "mañana.es"],
    ["IPv4 address", "127.0.0.1"],
    ["single label", "example"],
    ["empty", ""],
    ["url instead of host", "https://example.net"],
    ["reserved suffix", "example.localhost"],
    ["non-string", 42],
  ])("rejects %s with the catalogued code and never echoes the input", (_label, input) => {
    let caught: unknown;
    try {
      assertCanonicalScanHostname(input);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ScanHostnameError);
    expect((caught as ScanHostnameError).code).toBe("scan_hostname_not_canonical");
    expect((caught as Error).message).toBe("scan_hostname_not_canonical");
  });
});
