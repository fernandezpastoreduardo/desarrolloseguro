import { describe, expect, it } from "vitest";
import { extractPublicPolicyLinks, MAX_PUBLIC_POLICY_LINKS } from "./public-policy-link-extractor.js";
import { MAX_PUBLIC_PAGE_RESPONSE_BYTES } from "./public-page-response-budget.js";

describe("extractPublicPolicyLinks", () => {
  it("preserves bounded link provenance while removing query strings and fragments", () => {
    const html = `
      <a href="/politica-de-privacidad?campaign=secret#proveedores">Política de privacidad</a>
      <a href="https://Vendor.Example.com/privacy?email=secret#terms">Privacy information</a>
      <a href="https://terms.vendor.example.com/legal#privacy">Click here</a>
      <a href="/account">Account</a>
    `;

    expect(extractPublicPolicyLinks("WWW.Example.com", html)).toEqual([
      { hostname: "www.example.com", path: "/politica-de-privacidad", kind: "privacy", href: "https://www.example.com/politica-de-privacidad", anchorText: "Política de privacidad", documentRole: "audited_site_policy" },
      { hostname: "vendor.example.com", path: "/privacy", kind: "privacy", href: "https://vendor.example.com/privacy", anchorText: "Privacy information", documentRole: "provider_document" },
      { hostname: "terms.vendor.example.com", path: "/legal", kind: "terms", href: "https://terms.vendor.example.com/legal", anchorText: "Click here", documentRole: "provider_document" },
    ]);
  });

  it("recognizes policy language in nested anchor text", () => {
    expect(extractPublicPolicyLinks("example.com", `
      <a href="/legal"><span>Condiciones del servicio</span></a>
    `)).toEqual([{ hostname: "example.com", path: "/legal", kind: "terms", href: "https://example.com/legal", anchorText: "Condiciones del servicio", documentRole: "audited_site_policy" }]);
  });

  it("deduplicates normalized host and path pairs", () => {
    expect(extractPublicPolicyLinks("example.com", `
      <a href="https://EXAMPLE.com/privacy?one=1">Privacy</a>
      <a href="https://example.com/privacy?two=2#policy">Privacidad</a>
    `)).toEqual([{ hostname: "example.com", path: "/privacy", kind: "privacy", href: "https://example.com/privacy", anchorText: "Privacy", documentRole: "audited_site_policy" }]);
  });

  it("accepts HTTPS default ports and rejects non-default ports and HTTP", () => {
    expect(extractPublicPolicyLinks("example.com", `
      <a href="https://vendor.example.com:443/privacy">Privacy</a>
      <a href="https://vendor.example.com:8443/privacy">Privacy</a>
      <a href="http://vendor.example.com/privacy">Privacy</a>
    `)).toEqual([{ hostname: "vendor.example.com", path: "/privacy", kind: "privacy", href: "https://vendor.example.com/privacy", anchorText: "Privacy", documentRole: "audited_site_policy" }]);
  });

  it("rejects credentials, IP literals, private suffixes, unsafe schemes, and control paths", () => {
    const links = [
      "https://user:pass@vendor.example.com/privacy",
      "https://127.0.0.1/privacy",
      "https://[::1]/privacy",
      "https://router.local/privacy",
      "https://service.internal/privacy",
      "javascript:alert(1)",
      "https://vendor.example.com/%0a/privacy",
    ].map((href) => `<a href="${href}">Privacy policy</a>`).join("\n");

    expect(extractPublicPolicyLinks("example.com", links)).toEqual([]);
  });

  it.each([
    "https://8.8.8.8/privacy",
    "https://2130706433/privacy",
    "https://[2606:4700::1111]/privacy",
    "https://intranet/privacy",
    "https://localhost/privacy",
  ])("rechaza el enlace de política %s por IP literal o nombre sin punto", (href) => {
    expect(extractPublicPolicyLinks("example.com", `<a href="${href}">Privacy policy</a>`)).toEqual([]);
  });

  it("sigue aceptando un enlace de política a un host con punto", () => {
    expect(extractPublicPolicyLinks("example.com", `<a href="https://privacy.example.com/privacy">Privacy policy</a>`))
      .toEqual([expect.objectContaining({ hostname: "privacy.example.com", path: "/privacy" })]);
  });

  it("accepts a 278 KiB page and returns no links above the shared 1 MiB bound", () => {
    const html = "<a href='/privacy'>Privacy policy</a>";
    expect(extractPublicPolicyLinks("127.0.0.1", html)).toEqual([]);
    expect(extractPublicPolicyLinks("example.com", `${"x".repeat(278 * 1024)}${html}`)).toHaveLength(1);
    expect(extractPublicPolicyLinks("example.com", "x".repeat(MAX_PUBLIC_PAGE_RESPONSE_BYTES + 1))).toEqual([]);
  });

  it("caps output at the documented limit", () => {
    const html = Array.from({ length: MAX_PUBLIC_POLICY_LINKS + 10 }, (_, index) =>
      `<a href="https://vendor${index}.example.com/privacy">Privacy policy</a>`,
    ).join("\n");

    const result = extractPublicPolicyLinks("example.com", html);
    expect(result).toHaveLength(MAX_PUBLIC_POLICY_LINKS);
    expect(result[0]).toEqual({ hostname: "vendor0.example.com", path: "/privacy", kind: "privacy", href: "https://vendor0.example.com/privacy", anchorText: "Privacy policy", documentRole: "audited_site_policy" });
  });

  it("resolves relative hrefs from the fetched policy page path", () => {
    expect(extractPublicPolicyLinks("example.com", `<a href="processor">Processor privacy</a>`, "/legal/privacy"))
      .toEqual([{ hostname: "example.com", path: "/legal/processor", kind: "privacy", href: "https://example.com/legal/processor", anchorText: "Processor privacy", documentRole: "audited_site_policy" }]);
  });

  it.each([
    ["Data Processing Addendum", "/legal/dpa"],
    ["Subprocessor list", "/trust/subprocessors"],
    ["Service documentation", "/docs/service"],
    ["Technical documentation", "/docs/technical"],
  ])("includes explicit provider document link %s", (anchorText, path) => {
    expect(extractPublicPolicyLinks("example.com", `<a href="${path}">${anchorText}</a>`))
      .toEqual([{ hostname: "example.com", path, kind: "legal", href: `https://example.com${path}`, anchorText, documentRole: "provider_document" }]);
  });
});
