import { describe, expect, it } from "vitest";
import { classifyTrackerCookie, createPrivacyTrackerCatalog, INTEGRATED_TRACKER_COOKIE_RECOGNIZER, PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import { createPrivacyTrackerSeedV1 } from "./privacy-tracker-seed.js";
import { bindPageContext, NO_PAGE_CONTEXT } from "./privacy-tracker-page-context.js";

const SITE = "www.sitio-prueba.test";
const DIDOMI_CONTEXT = { signals: ["didomi_sdk_operative"] } as const;

describe("técnicas exentas condicionadas de Didomi con señal de SDK operativo (dictamen 21, L6)", () => {
  it.each(["didomi_token", "didomi_dcs", "euconsent-v2"])("reconoce %s como técnica de gestión del consentimiento con señal", (name) => {
    const catalog = createPrivacyTrackerCatalog(PRIVACY_TRACKER_CURATED_V1, createPrivacyTrackerSeedV1());
    expect(catalog.classifyTrackerCookie(name, SITE, SITE, DIDOMI_CONTEXT)).toEqual({
      recognized: true,
      providerId: "didomi",
      provider: "Didomi",
      category: "technical",
      basis: "first_party_site",
    });
  });

  it.each(["didomi_token", "didomi_dcs", "euconsent-v2"])("no reconoce %s sin señal: desconocida", (name) => {
    expect(classifyTrackerCookie(name, SITE, SITE).recognized).toBe(false);
    expect(classifyTrackerCookie(name, SITE, SITE, NO_PAGE_CONTEXT).recognized).toBe(false);
  });

  it("no reconoce cookies de Didomi de un dominio ajeno al sitio aunque haya señal", () => {
    expect(classifyTrackerCookie("didomi_token", "tercero.test", SITE, DIDOMI_CONTEXT).recognized).toBe(false);
  });

  it("no cambia la clasificación de otras cookies con señal Didomi", () => {
    expect(classifyTrackerCookie("_ga", SITE, SITE, DIDOMI_CONTEXT)).toMatchObject({ recognized: true, category: "analytics" });
    expect(classifyTrackerCookie("zz_cookie_desconocida", SITE, SITE, DIDOMI_CONTEXT).recognized).toBe(false);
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
