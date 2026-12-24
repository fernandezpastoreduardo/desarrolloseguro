import { describe, expect, it } from "vitest";
import { classifyIdentifierPurpose, IDENTIFIER_PURPOSE_RULES_VERSION } from "./public-audit-v2-identifier-purpose-rules.js";
import { IDENTIFIER_PURPOSE_RULES, type IdentifierPurposeRule } from "./public-audit-v2-identifier-purpose-rules-table.js";
import { TEST_IDENTIFIER_PURPOSE_RULES } from "./public-audit-v2-identifier-rules-test-fixture.js";

const GA = "google-analytics";
const base = { providerId: GA, hostname: "www.google-analytics.com", pathname: "/g/collect", paramName: "cid" };

describe("tabla de finalidad de identificadores (versionada, dictamen 32)", () => {
  it("declares the version identifier-purpose-rules-v2", () => {
    expect(IDENTIFIER_PURPOSE_RULES_VERSION).toBe("identifier-purpose-rules-v2");
  });

  it("has no production entries: no identifier is non-exempt by default (GA /g/collect and /collect with cid were retired)", () => {
    expect(IDENTIFIER_PURPOSE_RULES).toEqual([]);
  });

  it("the test fixture keeps every entry closed in form: tracking purpose, lowercase hosts, paths and parameter names", () => {
    for (const rule of TEST_IDENTIFIER_PURPOSE_RULES) {
      expect(rule.purpose).toBe("tracking");
      expect(rule.pathPrefix).toMatch(/^\/[a-z0-9/_-]+$/);
      expect(rule.hostnames.every((host) => host === host.toLowerCase() && !host.includes("/"))).toBe(true);
      expect(rule.paramNames.every((name) => name === name.toLowerCase())).toBe(true);
    }
  });
});

describe("classifyIdentifierPurpose con la tabla de producción (vacía)", () => {
  it.each([
    ["Google Analytics /g/collect with cid (indeterminate, retired)", base],
    ["Google Analytics /collect with cid (retired from the active catalogue)", { ...base, pathname: "/collect" }],
    ["Google Analytics /mp/collect with measurement_id (rule not active)", { ...base, pathname: "/mp/collect", paramName: "measurement_id" }],
    ["Hotjar uid", { providerId: "hotjar", hostname: "static.hotjar.com", pathname: "/g/collect", paramName: "uid" }],
  ])("returns undetermined for %s", (_label, input) => {
    expect(classifyIdentifierPurpose(input)).toBe("undetermined");
  });
});

describe("classifyIdentifierPurpose: mecánica de coincidencia (regla inyectada)", () => {
  const rules: readonly IdentifierPurposeRule[] = TEST_IDENTIFIER_PURPOSE_RULES;

  it("classifies an exact match as non_exempt_tracking", () => {
    expect(classifyIdentifierPurpose(base, rules)).toBe("non_exempt_tracking");
  });

  it.each([
    ["the bare registrable host", { hostname: "google-analytics.com" }],
    ["the regional analytics host", { hostname: "analytics.google.com" }],
    ["a deeper path under the prefix", { pathname: "/g/collect/extra" }],
    ["an uppercase parameter name", { paramName: "CID" }],
    ["an uppercase hostname and path", { hostname: "WWW.Google-Analytics.COM", pathname: "/G/COLLECT/" }],
  ])("accepts %s", (_label, override) => {
    expect(classifyIdentifierPurpose({ ...base, ...override }, rules)).toBe("non_exempt_tracking");
  });

  it("does not accept a false domain suffix such as evilgoogle-analytics.com", () => {
    expect(classifyIdentifierPurpose({ ...base, hostname: "evilgoogle-analytics.com" }, rules)).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...base, hostname: "google-analytics.com.evil.example" }, rules)).toBe("undetermined");
  });

  it("does not accept a path that only shares characters with the prefix", () => {
    expect(classifyIdentifierPurpose({ ...base, pathname: "/g/collectx" }, rules)).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...base, pathname: "/collection" }, rules)).toBe("undetermined");
  });

  it("does not accept a parameter other than the listed one, nor the same path under another provider or host", () => {
    expect(classifyIdentifierPurpose({ ...base, paramName: "uid" }, rules)).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...base, providerId: "example-ads" }, rules)).toBe("undetermined");
    expect(classifyIdentifierPurpose({ ...base, hostname: "www.google.com" }, rules)).toBe("undetermined");
  });
});
