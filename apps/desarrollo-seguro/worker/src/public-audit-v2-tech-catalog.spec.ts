import { describe, expect, it } from "vitest";
import { createTechCatalog } from "./public-audit-v2-tech-catalog.js";
import { validateTechCatalogEntry } from "./public-audit-v2-tech-catalog-entry-validator.js";
import { PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION } from "./public-audit-v2-tech-catalog-version.js";

function validEntry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    providerId: "example-analytics",
    product: "Example Analytics",
    storage: { type: "cookie", names: ["_exa", "_exa_*"] },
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

function errorCodes(result: ReturnType<typeof validateTechCatalogEntry>): string[] {
  return result.ok ? [] : result.errors.map((error) => `${error.path}:${error.code}`);
}

describe("validateTechCatalogEntry", () => {
  it("accepts a complete entry and returns it typed", () => {
    const result = validateTechCatalogEntry("entries[0]", validEntry());
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.entry.storage.names).toEqual(["_exa", "_exa_*"]);
  });

  it("reports every missing mandatory field, not only the first one", () => {
    const raw = validEntry();
    delete raw.purposeDescription;
    delete raw.primarySourceUrl;
    delete raw.exceptions;
    expect(errorCodes(validateTechCatalogEntry("entries[0]", raw))).toEqual([
      "entries[0].purposeDescription:missing_field",
      "entries[0].primarySourceUrl:missing_field",
      "entries[0].exceptions:missing_field",
    ]);
  });

  it("rejects unknown fields", () => {
    expect(errorCodes(validateTechCatalogEntry("entries[0]", validEntry({ extra: true }))))
      .toEqual(["entries[0].extra:unknown_field"]);
  });

  it("requires an https source URL without credentials", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ primarySourceUrl: "http://docs.example-analytics.com/x" }))))
      .toEqual(["e.primarySourceUrl:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ primarySourceUrl: "https://user:pw@docs.example.com/x" }))))
      .toEqual(["e.primarySourceUrl:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ primarySourceUrl: "no es una url" }))))
      .toEqual(["e.primarySourceUrl:invalid_value"]);
  });

  it("rejects generic cookie patterns and accepts specific prefixes", () => {
    for (const generic of ["*", "_*", "ab*", "__*", "1234*"]) {
      expect(errorCodes(validateTechCatalogEntry("e", validEntry({ storage: { type: "cookie", names: [generic] } }))))
        .toEqual(["e.storage.names[0]:invalid_value"]);
    }
    expect(validateTechCatalogEntry("e", validEntry({ storage: { type: "cookie", names: ["_exa_*"] } })).ok).toBe(true);
  });

  it("rejects impossible or malformed ISO dates", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ reviewedAt: "2026-02-30" }))))
      .toEqual(["e.reviewedAt:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ reviewedAt: "2026-12-1" }))))
      .toEqual(["e.reviewedAt:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ reviewedAt: "18/12/2026" }))))
      .toEqual(["e.reviewedAt:invalid_value"]);
  });

  it("bounds text lengths", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ purposeDescription: "x".repeat(301) }))))
      .toEqual(["e.purposeDescription:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ product: "A" }))))
      .toEqual(["e.product:invalid_value"]);
  });

  it("rejects endpoints outside the technology's own domains", () => {
    const result = validateTechCatalogEntry("e", validEntry({
      endpoints: [{ hostname: "tracker.other.com", pathPrefix: "/v1/collect" }],
    }));
    expect(errorCodes(result)).toEqual(["e.endpoints[0].hostname:invalid_value"]);
  });

  it("rejects a path prefix that is the root or ends with a slash", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({
      endpoints: [{ hostname: "collect.example-analytics.com", pathPrefix: "/" }],
    })))).toEqual(["e.endpoints[0].pathPrefix:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({
      endpoints: [{ hostname: "collect.example-analytics.com", pathPrefix: "/v1/collect/" }],
    })))).toEqual(["e.endpoints[0].pathPrefix:invalid_value"]);
  });

  it("requires at least one cookie or key name or one endpoint", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({
      storage: { type: "cookie", names: [] },
      endpoints: [],
    })))).toEqual(["e:invalid_value"]);
  });

  it("rejects non-canonical provider identifiers and unknown enums", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ providerId: "Example_Analytics" }))))
      .toEqual(["e.providerId:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ confidence: "certain" }))))
      .toEqual(["e.confidence:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ purpose: "advertising" }))))
      .toEqual(["e.purpose:invalid_value"]);
  });

  it("validates TCF identifiers: vendor range and purposes 1 to 10 without duplicates", () => {
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ tcf: { vendorId: 0, purposeIds: [] } }))))
      .toEqual(["e.tcf.vendorId:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ tcf: { vendorId: null, purposeIds: [11] } }))))
      .toEqual(["e.tcf.purposeIds[0]:invalid_value"]);
    expect(errorCodes(validateTechCatalogEntry("e", validEntry({ tcf: { vendorId: null, purposeIds: [1, 1] } }))))
      .toEqual(["e.tcf.purposeIds:duplicate"]);
  });

  it("does not echo rejected values in its errors", () => {
    const secret = "SECRETO_NO_COPIAR";
    const result = validateTechCatalogEntry("e", validEntry({ primarySourceUrl: `http://${secret}.example.com` }));
    expect(JSON.stringify(result)).not.toContain(secret);
  });
});

describe("createTechCatalog", () => {
  it("builds a frozen catalog with the current version when every entry is valid", () => {
    const built = createTechCatalog([validEntry()]);
    expect(built.ok).toBe(true);
    if (built.ok) {
      expect(built.catalog.version).toBe(PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION);
      expect(Object.isFrozen(built.catalog.entries)).toBe(true);
    }
  });

  it("fails closed on empty input, non-arrays and oversized lists", () => {
    expect(createTechCatalog([])).toEqual({ ok: false, errors: [{ path: "entries", code: "invalid_value" }] });
    expect(createTechCatalog({})).toEqual({ ok: false, errors: [{ path: "entries", code: "invalid_type" }] });
    expect(createTechCatalog(Array.from({ length: 201 }, () => validEntry())))
      .toEqual({ ok: false, errors: [{ path: "entries", code: "too_many_items" }] });
  });

  it("rejects the whole catalog when one entry is invalid", () => {
    const built = createTechCatalog([validEntry(), validEntry({ confidence: "x" })]);
    expect(built.ok).toBe(false);
    if (!built.ok) expect(built.errors).toEqual([{ path: "entries[1].confidence", code: "invalid_value" }]);
  });

  it("rejects duplicated provider and product pairs", () => {
    const otherEndpoint = [{ hostname: "collect.example-analytics.com", pathPrefix: "/v2/collect" }];
    const built = createTechCatalog([validEntry(), validEntry({ storage: { type: "cookie", names: ["_otra"] }, endpoints: otherEndpoint })]);
    expect(built).toEqual({ ok: false, errors: [{ path: "entries[1]", code: "duplicate" }] });
  });

  it("rejects the same cookie name or endpoint declared by two different entries", () => {
    const first = validEntry();
    const otherEndpoint = [{ hostname: "collect.example-analytics.com", pathPrefix: "/v2/collect" }];
    const sameCookie = validEntry({
      product: "Otro producto",
      storage: { type: "cookie", names: ["_exa"] },
      endpoints: otherEndpoint,
    });
    expect(createTechCatalog([first, sameCookie])).toEqual({
      ok: false,
      errors: [{ path: "entries[1].storage.names[0]", code: "duplicate" }],
    });
    const sameEndpoint = validEntry({ product: "Otro producto", storage: { type: "cookie", names: ["_otra"] } });
    expect(createTechCatalog([first, sameEndpoint])).toEqual({
      ok: false,
      errors: [{ path: "entries[1].endpoints[0]", code: "duplicate" }],
    });
  });

  it("allows the same cookie name in different storage types", () => {
    const built = createTechCatalog([
      validEntry(),
      validEntry({ product: "Otro producto", storage: { type: "local_storage", names: ["_exa"] }, endpoints: [] }),
    ]);
    expect(built.ok).toBe(true);
  });
});
