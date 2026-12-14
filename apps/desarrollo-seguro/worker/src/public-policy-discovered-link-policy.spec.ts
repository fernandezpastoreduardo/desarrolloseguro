import { describe, expect, it } from "vitest";
import { isSafeDiscoveredLink } from "./public-policy-discovered-link-policy.js";

const validLink = { hostname: "example.com", path: "/privacy", kind: "privacy" };

describe("isSafeDiscoveredLink", () => {
  it("accepts canonical first-party and provider document links", () => {
    expect(isSafeDiscoveredLink(validLink)).toBe(true);
    expect(isSafeDiscoveredLink({
      ...validLink,
      hostname: "privacy.vendor.example.net",
      path: "/legal",
      kind: "legal",
      href: "https://privacy.vendor.example.net/legal",
      anchorText: "Vendor privacy information",
      documentRole: "provider_document",
    })).toBe(true);
  });

  it.each([
    null,
    [],
    { ...validLink, path: "/privacy?token=x" },
    { ...validLink, path: "/privacy#section" },
    { ...validLink, path: "/privacy\\..\\admin" },
    { ...validLink, hostname: "EXAMPLE.COM" },
    { ...validLink, kind: "other" },
    { ...validLink, href: "https://other.example/privacy" },
    { ...validLink, anchorText: "x".repeat(201) },
    { ...validLink, documentRole: "unknown" },
    { ...validLink, extra: true },
  ])("rejects malformed or non-canonical links", (link) => {
    expect(isSafeDiscoveredLink(link)).toBe(false);
  });

  it("rejects objects with a non-standard prototype", () => {
    const link = Object.assign(Object.create({ trusted: true }), validLink);
    expect(isSafeDiscoveredLink(link)).toBe(false);
  });
});
