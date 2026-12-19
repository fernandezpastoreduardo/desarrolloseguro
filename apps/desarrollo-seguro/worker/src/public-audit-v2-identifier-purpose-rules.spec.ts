import { describe, expect, it } from "vitest";
import { classifyIdentifierPurpose, IDENTIFIER_PURPOSE_RULES_VERSION } from "./public-audit-v2-identifier-purpose-rules.js";
import { IDENTIFIER_PURPOSE_RULES } from "./public-audit-v2-identifier-purpose-rules-table.js";

const GA = "google-analytics";
const GA_HOST = "www.google-analytics.com";
const GA_PATH = "/g/collect";
const exact = { providerId: GA, hostname: GA_HOST, pathname: GA_PATH, paramName: "cid" };

describe("tabla de finalidad de identificadores (versionada)", () => {
  it("declares the version identifier-purpose-rules-v1", () => {
    expect(IDENTIFIER_PURPOSE_RULES_VERSION).toBe("identifier-purpose-rules-v1");
  });

  it("only lists providers with an official source (seed: Google Analytics)", () => {
    expect([...new Set(IDENTIFIER_PURPOSE_RULES.map((rule) => rule.providerId))]).toEqual([GA]);
  });

  it("keeps every entry closed: tracking purpose, lowercase hosts, paths and parameter names", () => {
    for (const rule of IDENTIFIER_PURPOSE_RULES) {
      expect(rule.purpose).toBe("tracking");
      expect(rule.pathPrefix).toMatch(/^\/[a-z0-9/_-]+$/);
      expect(rule.hostnames.every((host) => host === host.toLowerCase() && !host.includes("/"))).toBe(true);
      expect(rule.paramNames.every((name) => name === name.toLowerCase())).toBe(true);
      expect(rule.paramNames.length).toBeGreaterThan(0);
    }
  });
});

describe("classifyIdentifierPurpose", () => {
  it("classifies an exact match of the table as non_exempt_tracking", () => {
    expect(classifyIdentifierPurpose(exact)).toBe("non_exempt_tracking");
  });

  it.each([
    ["the bare registrable host", { hostname: "google-analytics.com" }],
    ["the regional analytics host", { hostname: "analytics.google.com", pathname: "/collect" }],
    ["the legacy /collect path", { pathname: "/collect" }],
    ["an uppercase parameter name", { paramName: "CID" }],
    ["an uppercase hostname", { hostname: "WWW.Google-Analytics.COM" }],
    ["a deeper path under the prefix", { pathname: "/g/collect/extra" }],
  ])("accepts %s", (_label, override) => {
    expect(classifyIdentifierPurpose({ ...exact, ...override })).toBe("non_exempt_tracking");
  });

  it("does not accept a false domain suffix such as evilgoogle-analytics.com", () => {
    expect(classifyIdentifierPurpose({ ...exact, hostname: "evilgoogle-analytics.com" })).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...exact, hostname: "google-analytics.com.evil.example" })).toBe("undetermined");
  });

  it("does not accept a path that only shares characters with the prefix", () => {
    expect(classifyIdentifierPurpose({ ...exact, pathname: "/g/collectx" })).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...exact, pathname: "/collection" })).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...exact, pathname: "/pixel.gif" })).toBe("undetermined");
  });

  it("does not accept a parameter other than the listed one", () => {
    expect(classifyIdentifierPurpose({ ...exact, paramName: "uid" })).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...exact, paramName: "_ga" })).toBe("undetermined");
  });

  it.each([
    ["a provider that is not listed", { providerId: "meta-pixel" }],
    ["HubSpot, pending an official source", { providerId: "hubspot" }],
    ["Hotjar, pending an official source", { providerId: "hotjar" }],
    ["the GTM exemption candidate", { providerId: "google-tag-manager" }],
  ])("returns undetermined for %s", (_label, override) => {
    expect(classifyIdentifierPurpose({ ...exact, ...override })).toBe("undetermined");
  });
});

describe("classifyIdentifierPurpose: casos límite de la coincidencia", () => {
  const GA = "google-analytics";

  it("compares host, path and parameter case-insensitively, with or without a trailing path segment", () => {
    expect(classifyIdentifierPurpose({ providerId: GA, hostname: "WWW.GOOGLE-ANALYTICS.COM", pathname: "/G/COLLECT/", paramName: "CID" }))
      .toBe("non_exempt_tracking");
  });

  it("accepts the listed analytics.google.com host and its subdomains, and no other domain with a similar suffix", () => {
    expect(classifyIdentifierPurpose({ providerId: GA, hostname: "analytics.google.com", pathname: "/g/collect", paramName: "cid" }))
      .toBe("non_exempt_tracking");
    expect(classifyIdentifierPurpose({ providerId: GA, hostname: "google-analytics.com.evil.example", pathname: "/g/collect", paramName: "cid" }))
      .toBe("undetermined");
  });

  it("does not classify the same host, path and parameter under another provider identifier", () => {
    expect(classifyIdentifierPurpose({ providerId: "example-ads", hostname: "www.google-analytics.com", pathname: "/g/collect", paramName: "cid" }))
      .toBe("undetermined");
  });

  it("does not accept the same path under an unrelated host", () => {
    expect(classifyIdentifierPurpose({ providerId: GA, hostname: "www.google.com", pathname: "/g/collect", paramName: "cid" }))
      .toBe("undetermined");
  });
});
