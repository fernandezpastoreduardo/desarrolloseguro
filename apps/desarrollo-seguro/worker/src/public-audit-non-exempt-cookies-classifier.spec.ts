import { describe, expect, it } from "vitest";
import type { PrivacyTrackerCookieClassification } from "./privacy-tracker-catalog-types.js";
import { countNonExemptCookies, type NonExemptCookieObservation } from "./public-audit-non-exempt-cookies-classifier.js";
import { nonExemptCategoryOf } from "./public-audit-non-exempt-cookie-categories.js";

const SITE = "www.example-site.es";

const ZERO = { analytics: 0, advertising: 0 };

describe("countNonExemptCookies con el catálogo de rastreadores existente", () => {
  it("cuenta cookies reconocidas de analítica y publicidad, de primera parte y de proveedor", () => {
    const result = countNonExemptCookies(
      [
        { name: "_ga", domain: SITE },
        { name: "_ga_ABC123", domain: ".google-analytics.com" },
        { name: "_fbp", domain: `.${SITE}` },
      ],
      SITE,
    );

    expect(result).toEqual({ total: 3, byCategory: { analytics: 2, advertising: 1 } });
  });

  it("no cuenta cookies no reconocidas", () => {
    const result = countNonExemptCookies(
      [
        { name: "vendor_pixel_x", domain: "tracker.example.net" },
        { name: "_ga", domain: "tienda.example.org" },
      ],
      SITE,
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
    );

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });

  it("no cuenta las categorías del catálogo fuera de analítica y publicidad (mapa de calor)", () => {
    const result = countNonExemptCookies([{ name: "_clck", domain: SITE }], SITE);

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });

  it("separa correctamente una mezcla de reconocidas, no reconocidas, técnicas y fuera de categoría", () => {
    const cookies: NonExemptCookieObservation[] = [
      { name: "_ga", domain: SITE },
      { name: "_fbp", domain: SITE },
      { name: "PHPSESSID", domain: SITE },
      { name: "_clck", domain: SITE },
      { name: "vendor_pixel_x", domain: "tracker.example.net" },
    ];

    const result = countNonExemptCookies(cookies, SITE);

    expect(result).toEqual({ total: 2, byCategory: { analytics: 1, advertising: 1 } });
  });

  it("devuelve recuentos a cero para una lista vacía", () => {
    expect(countNonExemptCookies([], SITE)).toEqual({ total: 0, byCategory: ZERO });
  });

  it("solo expone las categorías cerradas, sin nombres ni dominios de cookies", () => {
    const result = countNonExemptCookies([{ name: "_ga", domain: SITE }], SITE);

    expect(Object.keys(result)).toEqual(["total", "byCategory"]);
    expect(Object.keys(result.byCategory)).toEqual(["analytics", "advertising"]);
    expect(JSON.stringify(result)).not.toContain(SITE);
    expect(JSON.stringify(result)).not.toContain("_ga");
  });

  it("usa el reconocedor inyectado y sus categorías", () => {
    const recognizer = {
      classifyTrackerCookie: (): PrivacyTrackerCookieClassification => ({
        recognized: true,
        providerId: "synthetic-social",
        provider: "Synthetic Social",
        category: "social",
        basis: "provider_domain",
      }),
    };

    const result = countNonExemptCookies([{ name: "x", domain: "synthetic.example" }], SITE, recognizer);

    expect(result).toEqual({ total: 0, byCategory: ZERO });
  });
});

describe("nonExemptCategoryOf", () => {
  it("mapea analítica y publicidad, y deja fuera mapa de calor y redes sociales", () => {
    expect(nonExemptCategoryOf("analytics")).toBe("analytics");
    expect(nonExemptCategoryOf("advertising")).toBe("advertising");
    expect(nonExemptCategoryOf("heatmap")).toBeNull();
    expect(nonExemptCategoryOf("social")).toBeNull();
  });
});
