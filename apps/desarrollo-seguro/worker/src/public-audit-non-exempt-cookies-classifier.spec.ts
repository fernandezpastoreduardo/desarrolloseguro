import { describe, expect, it } from "vitest";
import type { PrivacyTrackerCookieClassification } from "./privacy-tracker-catalog-types.js";
import { countNonExemptCookies, type NonExemptCookieObservation } from "./public-audit-non-exempt-cookies-classifier.js";
import { nonExemptCategoryOf } from "./public-audit-non-exempt-cookie-categories.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";

const SITE = "www.example-site.es";

const ZERO = { analytics: 0, advertising: 0, heatmap: 0, social: 0 };

/** Reconocedor sintético: cualquier cookie se reconoce como de la categoría indicada. */
type SyntheticCategory = "social" | "heatmap" | "analytics" | "advertising" | "unclassified";

const recognizerFor = (category: SyntheticCategory) => ({
  classifyTrackerCookie: (): PrivacyTrackerCookieClassification =>
    category === "unclassified"
      ? { recognized: false, providerId: null, provider: null, category: null, basis: null }
      : { recognized: true, providerId: "synthetic", provider: "Synthetic", category, basis: "provider_domain" },
});

describe("countNonExemptCookies con el catálogo de rastreadores existente", () => {
  it("cuenta cookies reconocidas de analítica y publicidad, de primera parte y de proveedor", () => {
    const result = countNonExemptCookies(
      [
        { name: "_ga", domain: SITE },
        { name: "_ga_ABC123", domain: ".google-analytics.com" },
        { name: "_fbp", domain: `.${SITE}` },
      ],
      SITE,
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER,
    );

    expect(result).toEqual({ total: 3, byCategory: { ...ZERO, analytics: 2, advertising: 1 } });
  });

  it("cuenta cookies de mapa de calor reconocidas (Microsoft Clarity)", () => {
    const result = countNonExemptCookies([{ name: "_clck", domain: SITE }], SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

    expect(result).toEqual({ total: 1, byCategory: { ...ZERO, heatmap: 1 } });
  });

  it("no cuenta cookies no reconocidas", () => {
    const result = countNonExemptCookies(
      [
        { name: "vendor_pixel_x", domain: "tracker.example.net" },
        { name: "_ga", domain: "tienda.example.org" },
      ],
      SITE,
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER,
    );

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });

  it("no cuenta cookies técnicas ni de comprobación en el propio sitio", () => {
    const result = countNonExemptCookies(
      [
        { name: "PHPSESSID", domain: SITE },
        { name: "cookie_consent", domain: SITE },
        { name: "theme", domain: SITE },
      ],
      SITE,
      INTEGRATED_TRACKER_COOKIE_RECOGNIZER,
    );

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });

  it("cuenta una cookie de red social presente en la carga", () => {
    const result = countNonExemptCookies([{ name: "x", domain: "synthetic.example" }], SITE, recognizerFor("social"));

    expect(result).toEqual({ total: 1, byCategory: { ...ZERO, social: 1 } });
  });

  it("una lista sin cookies sociales (botón de compartir pasivo) cuenta 0 en social", () => {
    const result = countNonExemptCookies([], SITE, recognizerFor("social"));

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });

  it("separa correctamente una mezcla de reconocidas, no reconocidas, técnicas y sociales", () => {
    const cookies: NonExemptCookieObservation[] = [
      { name: "_ga", domain: SITE },
      { name: "_fbp", domain: SITE },
      { name: "PHPSESSID", domain: SITE },
      { name: "_clck", domain: SITE },
      { name: "vendor_pixel_x", domain: "tracker.example.net" },
    ];

    const result = countNonExemptCookies(cookies, SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

    expect(result).toEqual({ total: 3, byCategory: { ...ZERO, analytics: 1, advertising: 1, heatmap: 1 } });
  });

  it("devuelve recuentos a cero para una lista vacía", () => {
    expect(countNonExemptCookies([], SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER)).toEqual({ total: 0, byCategory: ZERO });
  });

  it("solo expone las categorías cerradas, sin nombres ni dominios de cookies", () => {
    const result = countNonExemptCookies([{ name: "_ga", domain: SITE }], SITE, INTEGRATED_TRACKER_COOKIE_RECOGNIZER);

    expect(Object.keys(result)).toEqual(["total", "byCategory"]);
    expect(Object.keys(result.byCategory)).toEqual(["analytics", "advertising", "heatmap", "social"]);
    expect(JSON.stringify(result)).not.toContain(SITE);
    expect(JSON.stringify(result)).not.toContain("_ga");
  });

  it("no cuenta cookies no reconocidas con un reconocedor inyectado", () => {
    const result = countNonExemptCookies([{ name: "x", domain: "synthetic.example" }], SITE, recognizerFor("unclassified"));

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });
});

describe("nonExemptCategoryOf", () => {
  it("mapea analítica, publicidad, mapa de calor y redes sociales", () => {
    expect(nonExemptCategoryOf("analytics")).toBe("analytics");
    expect(nonExemptCategoryOf("advertising")).toBe("advertising");
    expect(nonExemptCategoryOf("heatmap")).toBe("heatmap");
    expect(nonExemptCategoryOf("social")).toBe("social");
  });
});
