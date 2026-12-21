import { describe, expect, it } from "vitest";
import { POLICY_COOKIE_CATEGORIES, type PolicyCookieCategory } from "./public-audit-v2-cookie-policy-categories.js";
import {
  classificationWithoutCatalog,
  crossCheckCookie,
  declaredPurposeOf,
  discrepancyOf,
} from "./public-audit-v2-cookie-policy-cross-check-rules.js";
import type { CatalogCookieMatch } from "./public-audit-v2-cookie-policy-cross-check-types.js";

const ANALYTICS_MATCH: CatalogCookieMatch = { providerId: "synthetic-analytics", category: "analytics", basis: "provider_domain" };
const ADS_MATCH: CatalogCookieMatch = { providerId: "synthetic-ads", category: "advertising", basis: "first_party_site" };
const HEATMAP_MATCH: CatalogCookieMatch = { providerId: "synthetic-heatmap", category: "heatmap", basis: "provider_domain" };
const SOCIAL_MATCH: CatalogCookieMatch = { providerId: "synthetic-social", category: "social", basis: "provider_domain" };

describe("finalidad declarada (declaredPurposeOf)", () => {
  it("indica que la política no se leyó cuando no hay categorías", () => {
    expect(declaredPurposeOf(null)).toEqual({ status: "policy_not_read" });
  });

  it("indica no declarada cuando la lista de categorías está vacía", () => {
    expect(declaredPurposeOf([])).toEqual({ status: "not_declared" });
  });

  it("devuelve la única categoría declarada", () => {
    expect(declaredPurposeOf(["analytics"])).toEqual({ status: "declared", category: "analytics" });
  });

  it("marca como ambiguo un nombre declarado bajo varias categorías y conserva el orden", () => {
    expect(declaredPurposeOf(["social", "analytics"])).toEqual({ status: "ambiguous", categories: ["social", "analytics"] });
  });
});

describe("cookie no reconocida por el catálogo (la política no clasifica sola)", () => {
  it.each(POLICY_COOKIE_CATEGORIES.map((category) => [category]))(
    "una declaración única de %s queda indeterminate y nunca no exenta",
    (category) => {
      const result = crossCheckCookie("_declarada", null, [category as PolicyCookieCategory]);
      expect(result.legalClassification).toEqual({ status: "indeterminate", reason: "policy_only_pending_decision" });
      expect(result.legalClassification.status).not.toBe("non_exempt");
      expect(result.verifiedPurpose).toEqual({ status: "not_verified" });
      expect(result.discrepancy).toBeNull();
    },
  );

  it("una declaración contradictoria queda indeterminate por ambigüedad", () => {
    const result = crossCheckCookie("_dup", null, ["analytics", "social"]);
    expect(result.declaredPurpose).toEqual({ status: "ambiguous", categories: ["analytics", "social"] });
    expect(result.legalClassification).toEqual({ status: "indeterminate", reason: "policy_ambiguous" });
  });

  it("una cookie no declarada ni reconocida no cuenta y no genera discrepancia", () => {
    const result = crossCheckCookie("_sin_declarar", null, []);
    expect(result).toEqual({
      name: "_sin_declarar",
      declaredPurpose: { status: "not_declared" },
      observedBehavior: { status: "installed_before_choice" },
      verifiedPurpose: { status: "not_verified" },
      legalClassification: { status: "unrecognized" },
      discrepancy: null,
    });
  });

  it("sin política leída la cookie no reconocida queda unrecognized", () => {
    const result = crossCheckCookie("_x", null, null);
    expect(result.declaredPurpose).toEqual({ status: "policy_not_read" });
    expect(result.legalClassification).toEqual({ status: "unrecognized" });
  });

  it("classificationWithoutCatalog cubre todos los estados de finalidad declarada", () => {
    expect(classificationWithoutCatalog({ status: "declared", category: "tracking" })).toEqual({
      status: "indeterminate",
      reason: "policy_only_pending_decision",
    });
    expect(classificationWithoutCatalog({ status: "ambiguous", categories: ["social", "heatmap"] })).toEqual({
      status: "indeterminate",
      reason: "policy_ambiguous",
    });
    expect(classificationWithoutCatalog({ status: "not_declared" })).toEqual({ status: "unrecognized" });
    expect(classificationWithoutCatalog({ status: "policy_not_read" })).toEqual({ status: "unrecognized" });
  });
});

describe("cookie reconocida por el catálogo (el catálogo prevalece, decisión 6)", () => {
  it.each([
    ["analytics", ANALYTICS_MATCH],
    ["advertising", ADS_MATCH],
    ["heatmap", HEATMAP_MATCH],
    ["social", SOCIAL_MATCH],
  ] as const)("cuenta como no exenta la categoría de catálogo %s sin política", (category, match) => {
    const result = crossCheckCookie("_c", match, null);
    expect(result.legalClassification).toEqual({ status: "non_exempt", category });
    expect(result.declaredPurpose).toEqual({ status: "policy_not_read" });
    expect(result.discrepancy).toBeNull();
  });

  it("expone la coincidencia como finalidad acreditada con proveedor y base", () => {
    const result = crossCheckCookie("_c", ADS_MATCH, null);
    expect(result.verifiedPurpose).toEqual({
      status: "catalog_match",
      category: "advertising",
      providerId: "synthetic-ads",
      basis: "first_party_site",
    });
  });

  it("no registra discrepancia cuando la política declara la misma categoría", () => {
    const result = crossCheckCookie("_c", ANALYTICS_MATCH, ["analytics"]);
    expect(result.legalClassification).toEqual({ status: "non_exempt", category: "analytics" });
    expect(result.discrepancy).toBeNull();
  });

  it("registra como discrepancia informativa una categoría declarada distinta, sin cambiar la clasificación", () => {
    const result = crossCheckCookie("_c", ADS_MATCH, ["tracking"]);
    expect(result.legalClassification).toEqual({ status: "non_exempt", category: "advertising" });
    expect(result.discrepancy).toEqual({
      kind: "declared_category_differs_from_catalog",
      declaredCategories: ["tracking"],
      catalogCategory: "advertising",
    });
  });

  it("no registra discrepancia si una de las categorías contradictorias coincide con el catálogo", () => {
    const result = crossCheckCookie("_c", ANALYTICS_MATCH, ["analytics", "social"]);
    expect(result.declaredPurpose).toEqual({ status: "ambiguous", categories: ["analytics", "social"] });
    expect(result.legalClassification).toEqual({ status: "non_exempt", category: "analytics" });
    expect(result.discrepancy).toBeNull();
  });

  it("registra discrepancia si ninguna de las categorías contradictorias coincide con el catálogo", () => {
    const result = crossCheckCookie("_c", HEATMAP_MATCH, ["analytics", "social"]);
    expect(result.discrepancy).toEqual({
      kind: "declared_category_differs_from_catalog",
      declaredCategories: ["analytics", "social"],
      catalogCategory: "heatmap",
    });
  });

  it("no registra discrepancia cuando la cookie reconocida no aparece en la política", () => {
    const result = crossCheckCookie("_c", SOCIAL_MATCH, []);
    expect(result.declaredPurpose).toEqual({ status: "not_declared" });
    expect(result.legalClassification).toEqual({ status: "non_exempt", category: "social" });
    expect(result.discrepancy).toBeNull();
  });
});

describe("discrepancyOf", () => {
  it("devuelve null si no hay lectura o declaración", () => {
    expect(discrepancyOf("analytics", null)).toBeNull();
    expect(discrepancyOf("analytics", [])).toBeNull();
  });

  it("devuelve null si la categoría del catálogo está entre las declaradas", () => {
    expect(discrepancyOf("social", ["analytics", "social"])).toBeNull();
  });

  it("devuelve la discrepancia con las categorías declaradas tal como llegan", () => {
    expect(discrepancyOf("advertising", ["tracking"])).toEqual({
      kind: "declared_category_differs_from_catalog",
      declaredCategories: ["tracking"],
      catalogCategory: "advertising",
    });
  });
});
