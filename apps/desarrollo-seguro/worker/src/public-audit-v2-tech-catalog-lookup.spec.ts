import { describe, expect, it } from "vitest";
import { createTechCatalog, type TechCatalog } from "./public-audit-v2-tech-catalog.js";
import { lookupTechCatalog } from "./public-audit-v2-tech-catalog-lookup.js";
import type { TechCatalogEntry } from "./public-audit-v2-tech-catalog-types.js";

function entry(overrides: Partial<TechCatalogEntry>): Record<string, unknown> {
  return {
    providerId: "example-analytics",
    product: "Example Analytics",
    storage: { type: "cookie", names: ["_exa"] },
    scope: "first_party",
    hostnames: ["example-analytics.com"],
    endpoints: [{ hostname: "collect.example-analytics.com", pathPrefix: "/v1/collect" }],
    purpose: "individualized_tracking",
    purposeDescription: "Medición con identificador persistente de cliente.",
    tcf: { vendorId: null, purposeIds: [] },
    primarySourceUrl: "https://docs.example-analytics.com/cookies",
    legalBasis: "No declarado en la fuente primaria.",
    exceptions: [],
    reviewedAt: "2026-12-18",
    ruleVersion: "tech-catalog-rule-v1",
    confidence: "high",
    ...overrides,
  };
}

function buildCatalog(entries: Record<string, unknown>[]): TechCatalog {
  const built = createTechCatalog(entries);
  if (!built.ok) throw new Error(`fixture inválido: ${JSON.stringify(built.errors)}`);
  return built.catalog;
}

const catalog = buildCatalog([
  entry({ storage: { type: "cookie", names: ["_exa", "_exa_*"] } }),
  entry({
    providerId: "other-tool",
    product: "Other Tool",
    storage: { type: "local_storage", names: ["other_tool_id"] },
    hostnames: ["other-tool.net"],
    endpoints: [{ hostname: "t.other-tool.net", pathPrefix: "/beacon" }],
    purpose: "technical_check",
    confidence: "low",
  }),
]);

describe("lookupTechCatalog storage queries", () => {
  it("returns the catalogued entry for an exact cookie name, with its purpose and catalog version", () => {
    const result = lookupTechCatalog(catalog, { kind: "storage", type: "cookie", name: "_exa" });
    expect(result.status).toBe("catalogued");
    if (result.status === "catalogued") {
      expect(result.purpose).toBe("individualized_tracking");
      expect(result.entry.providerId).toBe("example-analytics");
      expect(result.catalogVersion).toBe("tech-catalog-v3");
    }
  });

  it("matches a specific prefix pattern", () => {
    const result = lookupTechCatalog(catalog, { kind: "storage", type: "cookie", name: "_exa_ABC123" });
    expect(result).toMatchObject({ status: "catalogued", purpose: "individualized_tracking" });
  });

  it("treats an uncatalogued cookie as not evaluated, never as a candidate", () => {
    const result = lookupTechCatalog(catalog, { kind: "storage", type: "cookie", name: "_exb" });
    expect(result).toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
  });

  it("does not match a name of another storage type", () => {
    expect(lookupTechCatalog(catalog, { kind: "storage", type: "local_storage", name: "_exa" }))
      .toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
  });

  it("is case sensitive for cookie names", () => {
    expect(lookupTechCatalog(catalog, { kind: "storage", type: "cookie", name: "_EXA" }).status).toBe("not_catalogued");
  });

  it("returns the purpose of a non-tracking entry without treating it as tracking", () => {
    const result = lookupTechCatalog(catalog, { kind: "storage", type: "local_storage", name: "other_tool_id" });
    expect(result).toMatchObject({ status: "catalogued", purpose: "technical_check" });
  });
});

describe("lookupTechCatalog endpoint queries", () => {
  it("matches the exact endpoint and paths below it by segments", () => {
    const exact = lookupTechCatalog(catalog, { kind: "endpoint", hostname: "collect.example-analytics.com", pathname: "/v1/collect" });
    const below = lookupTechCatalog(catalog, { kind: "endpoint", hostname: "collect.example-analytics.com", pathname: "/v1/collect/x" });
    expect(exact.status).toBe("catalogued");
    expect(below.status).toBe("catalogued");
  });

  it("does not match a path that only shares the prefix as text", () => {
    expect(lookupTechCatalog(catalog, { kind: "endpoint", hostname: "collect.example-analytics.com", pathname: "/v1/collection" }))
      .toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
  });

  it("matches the host and its subdomains, but not look-alike suffixes", () => {
    expect(lookupTechCatalog(catalog, { kind: "endpoint", hostname: "COLLECT.example-analytics.com", pathname: "/v1/collect" }).status)
      .toBe("catalogued");
    expect(lookupTechCatalog(catalog, { kind: "endpoint", hostname: "fakecollect.example-analytics.com", pathname: "/v1/collect" }).status)
      .toBe("not_catalogued");
    expect(lookupTechCatalog(catalog, { kind: "endpoint", hostname: "collect.example-analytics.com.evil.net", pathname: "/v1/collect" }).status)
      .toBe("not_catalogued");
  });

  it("never returns a candidate or a provider-level finding for a host alone", () => {
    // Un host sin ruta no alcanza el endpoint específico: la búsqueda no atribuye finalidad.
    expect(lookupTechCatalog(catalog, { kind: "endpoint", hostname: "example-analytics.com", pathname: "/" }))
      .toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
  });
});

describe("lookupTechCatalog ambiguity", () => {
  it("reports ambiguity instead of choosing one entry when two entries claim the same name", () => {
    const ambiguous = buildCatalog([
      entry({ storage: { type: "cookie", names: ["_exa_*"] } }),
      entry({
        product: "Second product",
        storage: { type: "cookie", names: ["_exa_ABC123"] },
        endpoints: [{ hostname: "second.example-analytics.com", pathPrefix: "/collect" }],
        purpose: "audience_measurement",
      }),
    ]);
    expect(lookupTechCatalog(ambiguous, { kind: "storage", type: "cookie", name: "_exa_ABC123" }))
      .toEqual({ status: "ambiguous", purpose: "not_evaluated", matchCount: 2 });
  });
});
