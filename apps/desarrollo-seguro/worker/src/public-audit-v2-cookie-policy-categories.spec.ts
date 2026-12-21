import { describe, expect, it } from "vitest";
import { categoryOfLabel, POLICY_COOKIE_CATEGORIES } from "./public-audit-v2-cookie-policy-categories.js";

describe("categorías cerradas de R1", () => {
  it("expone exactamente las cinco categorías de no exención", () => {
    expect([...POLICY_COOKIE_CATEGORIES]).toEqual(["analytics", "advertising", "tracking", "heatmap", "social"]);
  });

  it.each([
    ["Analítica", "analytics"],
    ["estadística", "analytics"],
    ["Medición", "analytics"],
    ["Publicidad", "advertising"],
    ["marketing", "advertising"],
    ["Personalización de anuncios", "advertising"],
    ["rendimiento publicitario", "advertising"],
    ["Seguimiento", "tracking"],
    ["Mapa de calor", "heatmap"],
    ["mapas de calor", "heatmap"],
    ["Redes sociales", "social"],
  ])("reconoce el sinónimo «%s» como %s", (label, category) => {
    expect(categoryOfLabel(label)).toBe(category);
  });

  it("ignora espacios sobrantes y diferencias de diacríticos en la etiqueta completa", () => {
    expect(categoryOfLabel("  Analitica   ")).toBe("analytics");
    expect(categoryOfLabel("Redes   sociales")).toBe("social");
  });

  it.each(["técnica", "funcional", "necesaria", "preferencias", "analíticas", "cookies de publicidad", "Analítica y publicidad", ""])(
    "no reconoce «%s» como categoría de no exención",
    (label) => {
      expect(categoryOfLabel(label)).toBeNull();
    },
  );
});
