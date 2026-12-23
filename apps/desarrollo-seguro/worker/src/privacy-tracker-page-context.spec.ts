import { describe, expect, it } from "vitest";
import { classifyTrackerCookie, createPrivacyTrackerCatalog, INTEGRATED_TRACKER_COOKIE_RECOGNIZER, PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import { createPrivacyTrackerSeedV1 } from "./privacy-tracker-seed.js";
import { bindPageContext, NO_PAGE_CONTEXT } from "./privacy-tracker-page-context.js";

const SITE = "www.sitio-prueba.test";
const DIDOMI_CONTEXT = { signals: ["didomi_script"] } as const;

describe("didomi_token como técnica exenta con señal de página (dictamen 20, sección 2)", () => {
  it("reconoce didomi_token como técnica de gestión del consentimiento cuando hay señal Didomi", () => {
    const catalog = createPrivacyTrackerCatalog(PRIVACY_TRACKER_CURATED_V1, createPrivacyTrackerSeedV1());
    expect(catalog.classifyTrackerCookie("didomi_token", SITE, SITE, DIDOMI_CONTEXT)).toEqual({
      recognized: true,
      providerId: "didomi",
      provider: "Didomi",
      category: "technical",
      basis: "first_party_site",
    });
  });

  it("no reconoce didomi_token sin señal Didomi: comportamiento anterior", () => {
    expect(classifyTrackerCookie("didomi_token", SITE, SITE).recognized).toBe(false);
    expect(classifyTrackerCookie("didomi_token", SITE, SITE, NO_PAGE_CONTEXT).recognized).toBe(false);
  });

  it("no reconoce didomi_token de un dominio ajeno al sitio aunque haya señal", () => {
    expect(classifyTrackerCookie("didomi_token", "tercero.test", SITE, DIDOMI_CONTEXT).recognized).toBe(false);
  });

  it("no cambia la clasificación de otras cookies con señal Didomi", () => {
    expect(classifyTrackerCookie("_ga", SITE, SITE, DIDOMI_CONTEXT)).toMatchObject({ recognized: true, category: "analytics" });
    expect(classifyTrackerCookie("zz_cookie_desconocida", SITE, SITE, DIDOMI_CONTEXT).recognized).toBe(false);
    expect(classifyTrackerCookie("didomi_dcs", SITE, SITE, DIDOMI_CONTEXT).recognized).toBe(false);
  });

  it("la técnica no cuenta como rastreador en el reconocedor integrado sin contexto", () => {
    expect(INTEGRATED_TRACKER_COOKIE_RECOGNIZER.classifyTrackerCookie("didomi_token", SITE, SITE).recognized).toBe(false);
  });
});

describe("bindPageContext", () => {
  it("fija el contexto de página para todas las llamadas del reconocedor ligado", () => {
    const bound = bindPageContext(INTEGRATED_TRACKER_COOKIE_RECOGNIZER, DIDOMI_CONTEXT);
    expect(bound.classifyTrackerCookie("didomi_token", SITE, SITE)).toMatchObject({ recognized: true, category: "technical" });
    expect(bound.classifyTrackerCookie("_ga", SITE, SITE)).toMatchObject({ recognized: true, category: "analytics" });
  });

  it("sin señales el reconocedor ligado se comporta como el original", () => {
    const bound = bindPageContext(INTEGRATED_TRACKER_COOKIE_RECOGNIZER, NO_PAGE_CONTEXT);
    expect(bound.classifyTrackerCookie("didomi_token", SITE, SITE).recognized).toBe(false);
  });
});
