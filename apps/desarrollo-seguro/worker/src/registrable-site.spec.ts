import { describe, expect, it } from "vitest";
import { isSameRegistrableSite, registrableSiteOf } from "./registrable-site.js";

describe("registrable site", () => {
  it.each([
    ["example.org", "example.org"],
    ["www.example.org", "example.org"],
    ["shop.example.org", "example.org"],
    ["a.b.example.org", "example.org"],
    ["EXAMPLE.org.", "example.org"],
    ["shop.example.co.uk", "example.co.uk"],
    ["www.example.com.es", "example.com.es"],
  ])("reduces %s to %s", (host, site) => {
    expect(registrableSiteOf(host)).toBe(site);
  });

  it.each(["localhost", "127.0.0.1", "[::1]", "2001:db8::1", "", "example..org", "exa mple.org"])(
    "has no registrable site for %s (fails closed)",
    (host) => {
      expect(registrableSiteOf(host)).toBeNull();
    },
  );

  it.each([
    ["example.org", "shop.example.org", true],
    ["example.org", "www.example.org", true],
    ["www.example.org", "example.org", true],
    ["example.co.uk", "shop.example.co.uk", true],
    ["example.org", "example.net", false],
    ["example.co.uk", "other.co.uk", false],
    ["example.org", "example.org.evil.net", false],
    ["example.org", "localhost", false],
    ["127.0.0.1", "127.0.0.2", false],
  ])("compares %s with %s as same site: %s", (left, right, same) => {
    expect(isSameRegistrableSite(left, right)).toBe(same);
  });
});
