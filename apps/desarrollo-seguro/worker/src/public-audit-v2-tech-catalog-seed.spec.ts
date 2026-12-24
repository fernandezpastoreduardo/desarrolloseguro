import { describe, expect, it } from "vitest";
import { lookupTechCatalog } from "./public-audit-v2-tech-catalog-lookup.js";
import {
  TECH_CATALOG_EXCLUSIONS,
  TECH_CATALOG_SEED_BUILD,
  TECH_CATALOG_SEED_ENTRIES,
} from "./public-audit-v2-tech-catalog-seed.js";
import { PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION } from "./public-audit-v2-tech-catalog-version.js";

const SEED_CATALOG = TECH_CATALOG_SEED_BUILD.ok ? TECH_CATALOG_SEED_BUILD.catalog : failSeed();

describe("tech catalog seed", () => {
  it("builds with the validator on every run (fail-closed)", () => {
    expect(TECH_CATALOG_SEED_BUILD.ok).toBe(true);
    if (TECH_CATALOG_SEED_BUILD.ok) expect(TECH_CATALOG_SEED_BUILD.catalog.version).toBe(PUBLIC_AUDIT_V2_TECH_CATALOG_VERSION);
  });

  it("contains only Google Analytics, the only technology with an official source cited in the repository", () => {
    expect(TECH_CATALOG_SEED_ENTRIES.map((entry) => entry.providerId)).toEqual(["google-analytics"]);
  });

  it("records the official cookie source and leaves the TCF vendor unassigned", () => {
    const [ga] = TECH_CATALOG_SEED_ENTRIES;
    expect(ga.primarySourceUrl).toBe("https://support.google.com/analytics/answer/11397207");
    expect(ga.storage.names).toEqual(["_ga", "_ga_*"]);
    expect(ga.tcf).toEqual({ vendorId: null, purposeIds: [] });
    expect(ga.legalBasis).toBe("No declarado en la fuente primaria.");
  });

  it("dictamen 35 p.3: contexto directo de Google Analytics y contexto auxiliar de Tag Manager/gtag.js", () => {
    const [ga] = TECH_CATALOG_SEED_ENTRIES;
    expect(ga.contextEvidence).toEqual([
      { hostname: "google-analytics.com", role: "direct" },
      { hostname: "analytics.google.com", role: "direct" },
      { hostname: "googletagmanager.com", pathPrefix: "/gtag/js", role: "auxiliary" },
      { hostname: "www.googletagmanager.com", pathPrefix: "/gtag/js", role: "auxiliary" },
    ]);
  });

  it("classifies the GA client cookie as individualized tracking and no longer catalogues /g/collect (dictamen 32)", () => {
    const byCookie = lookupTechCatalog(SEED_CATALOG, {
      kind: "storage", type: "cookie", name: "_ga",
    });
    const byContainerCookie = lookupTechCatalog(SEED_CATALOG, {
      kind: "storage", type: "cookie", name: "_ga_ABC123XYZ",
    });
    const byEndpoint = lookupTechCatalog(SEED_CATALOG, {
      kind: "endpoint", hostname: "www.google-analytics.com", pathname: "/g/collect",
    });
    expect(byCookie).toMatchObject({ status: "catalogued", purpose: "individualized_tracking" });
    expect(byContainerCookie).toMatchObject({ status: "catalogued", purpose: "individualized_tracking" });
    expect(byEndpoint).toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
    expect(TECH_CATALOG_SEED_ENTRIES[0].endpoints).toEqual([]);
  });

  it("does not catalogue Google Tag Manager, whose presence assigns no purpose", () => {
    const result = lookupTechCatalog(SEED_CATALOG, {
      kind: "endpoint", hostname: "www.googletagmanager.com", pathname: "/gtag/js",
    });
    expect(result).toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
  });

  it("does not catalogue Hotjar or other providers without a cited official source", () => {
    const catalog = SEED_CATALOG;
    for (const name of ["_hjCookieTest", "_hjSessionStorageTest", "_hjSessionUser_123", "_fbp", "_ttp"]) {
      expect(lookupTechCatalog(catalog, { kind: "storage", type: "cookie", name }))
        .toEqual({ status: "not_catalogued", purpose: "not_evaluated" });
    }
  });

  it("lists Google Tag Manager and Matomo Cloud as documented exclusions with a reason", () => {
    expect(TECH_CATALOG_EXCLUSIONS.map((exclusion) => exclusion.product)).toEqual(["Google Tag Manager", "Matomo Cloud"]);
    for (const exclusion of TECH_CATALOG_EXCLUSIONS) expect(exclusion.reason.length).toBeGreaterThan(10);
  });

  it("keeps the excluded products out of the catalogue entries", () => {
    const products = TECH_CATALOG_SEED_ENTRIES.map((entry) => entry.product.toLowerCase());
    expect(products.some((product) => product.includes("tag manager") || product.includes("matomo"))).toBe(false);
  });
});

function failSeed(): never {
  throw new Error("La semilla del catálogo de tecnologías no es válida.");
}
