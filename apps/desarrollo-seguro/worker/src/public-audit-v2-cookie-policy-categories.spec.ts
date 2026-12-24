import { describe, expect, it } from "vitest";
import { categoryOfLabel, isTechnicalLabel, POLICY_COOKIE_CATEGORIES } from "./public-audit-v2-cookie-policy-categories.js";

describe("grupo técnico o necesario (decisión A, 2026-12-24)", () => {
  it.each([
    "técnica",
    "Técnicas",
    "necesaria",
    "NECESARIAS",
    "  Técnica  ",
    "estrictamente necesaria",
    "Imprescindible",
    "funcional",
    "Preferencias",
    "personalización",
    "Seguridad",
    "Sesión",
    "consentimiento",
    "Gestión del CMP",
  ])("reconoce «%s» como grupo técnico", (label) => {
    expect(isTechnicalLabel(label)).toBe(true);
    expect(categoryOfLabel(label)).toBeNull();
  });

  it.each(["técnica o necesaria", "Cookies técnicas", "Analítica", "personalización de anuncios", ""])(
    "no reconoce «%s» como grupo técnico",
    (label) => {
      expect(isTechnicalLabel(label)).toBe(false);
    },
  );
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
