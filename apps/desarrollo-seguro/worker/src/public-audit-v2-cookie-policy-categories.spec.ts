import { describe, expect, it } from "vitest";
import { categoryOfLabel, POLICY_COOKIE_CATEGORIES, statedPurposeOfLabel } from "./public-audit-v2-cookie-policy-categories.js";

describe("sinónimos del grupo técnico (dictamen 34, C1)", () => {
  it.each([
    "estrictamente necesaria", "imprescindible", "funcional", "personalización", "seguridad", "sesión",
    "consentimiento", "gestión del CMP",
  ])("«%s» es una declaración técnica del sitio, no una categoría de no exención", (label) => {
    expect(statedPurposeOfLabel(label)).toBe("technical");
    expect(categoryOfLabel(label)).toBeNull();
  });

  it("«preferencias» conserva su propia atribución (CLAVES, dictamen 12) y la publicidad no pasa a técnica", () => {
    expect(statedPurposeOfLabel("preferencias")).toBe("preferences");
    expect(statedPurposeOfLabel("personalización de anuncios")).toBeNull();
  });
});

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
