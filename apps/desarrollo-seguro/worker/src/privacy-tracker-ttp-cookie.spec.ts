import { describe, expect, it } from "vitest";
import { classifyTrackerCookie, PRIVACY_TRACKER_CURATED_V1 } from "./privacy-tracker-catalog.js";
import {
  annotateBrowserObservationWithRecognition,
  createDefaultPublicAuditTrackerCatalogV2,
} from "./public-audit-v2-tracker-recognition-annotator.js";
import type { PublicAuditV2BrowserObservation } from "./public-audit-v2-browser-observation-types.js";

/** Especificación: agentic-guidelines/desarrollo-seguro/noche/T2-cookie-ttp.md (dictamen n.º 22, 3; dictamen n.º 15, 8.2-8.3). */

const SITE = "advertiser.example";
const TIKTOK_PIXEL = { recognized: true, providerId: "tiktok-pixel", provider: "TikTok Pixel", category: "advertising" };

describe("T2 · cookie _ttp del Pixel de TikTok: positivos", () => {
  it("reconoce _ttp en .tiktok.com como tercera parte del proveedor", () => {
    expect(classifyTrackerCookie("_ttp", ".tiktok.com")).toEqual({ ...TIKTOK_PIXEL, basis: "provider_domain" });
  });

  it("reconoce _ttp en subdominios de tiktok.com por límite de etiqueta", () => {
    expect(classifyTrackerCookie("_ttp", ".analytics.tiktok.com")).toEqual({ ...TIKTOK_PIXEL, basis: "provider_domain" });
    expect(classifyTrackerCookie("_ttp", "www.tiktok.com")).toEqual({ ...TIKTOK_PIXEL, basis: "provider_domain" });
  });

  it("reconoce _ttp como primera parte cuando el dominio de la cookie es el del sitio anunciante", () => {
    expect(classifyTrackerCookie("_ttp", SITE, SITE)).toEqual({ ...TIKTOK_PIXEL, basis: "first_party_site" });
    expect(classifyTrackerCookie("_ttp", `.${SITE}`, SITE)).toEqual({ ...TIKTOK_PIXEL, basis: "first_party_site" });
  });

  it("declara la entrada del Pixel con su host, su dominio de cookie y la duración de referencia de 13 meses", () => {
    const entry = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "tiktok-pixel");
    expect(entry).toMatchObject({
      hostnames: ["analytics.tiktok.com"],
      cookieDomains: ["tiktok.com"],
      cookieNames: expect.arrayContaining(["_ttp"]),
      firstPartyNames: expect.arrayContaining(["_ttp"]),
      category: "advertising",
      referencePurpose: "advertising",
      referenceDuration: "13 meses",
      sourceUrl: "https://ads.tiktok.com/help/article/using-cookies-with-tiktok-pixel",
    });
  });
});

describe("T2 · cookie _ttp: negativos", () => {
  it("no reconoce _ttp en un dominio ajeno ni como primera parte sin sitio indicado", () => {
    expect(classifyTrackerCookie("_ttp", "example.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_ttp", SITE)).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_ttp", "other.example", SITE)).toMatchObject({ recognized: false });
  });

  it("no reconoce dominios que solo terminan como tiktok.com", () => {
    for (const domain of [".nottiktok.com", ".faketiktok.com", ".tiktok.com.evil.example", "tiktok.co"]) {
      expect(classifyTrackerCookie("_ttp", domain), domain).toMatchObject({ recognized: false });
      expect(classifyTrackerCookie("_ttp", domain, SITE), `${domain} con sitio`).toMatchObject({ recognized: false });
    }
  });

  it("no reconoce _ttp como primera parte de un sitio distinto del dominio de la cookie", () => {
    expect(classifyTrackerCookie("_ttp", ".other-site.example", SITE)).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("_ttp", "advertiser.example.evil", SITE)).toMatchObject({ recognized: false });
  });
});

describe("T2 · ttp inerte y nombres cercanos", () => {
  it("mantiene ttp inerte en .tiktok.com, en subdominios y en sitios anunciantes", () => {
    expect(classifyTrackerCookie("ttp", ".tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", ".analytics.tiktok.com")).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", SITE, SITE)).toMatchObject({ recognized: false });
    expect(classifyTrackerCookie("ttp", `.${SITE}`, SITE)).toMatchObject({ recognized: false });
  });

  it("no reconoce nombres parecidos a _ttp (sufijos, prefijos, mayúsculas, espacios)", () => {
    for (const name of ["__ttp", "_ttp2", "_ttp_", "_ttpx", "_ttps", "_TTP", "_Ttp", "_tt", "tt_p", "_ttp ", " _ttp"]) {
      expect(classifyTrackerCookie(name, ".tiktok.com"), `[${name}] en tiktok.com`).toMatchObject({ recognized: false });
      expect(classifyTrackerCookie(name, SITE, SITE), `[${name}] primera parte`).toMatchObject({ recognized: false });
    }
  });

  it("ttp no figura en cookieNames ni en firstPartyNames de ninguna entrada, y sí en pendientes de TikTok", () => {
    for (const entry of PRIVACY_TRACKER_CURATED_V1) {
      expect(entry.cookieNames, entry.providerId).not.toContain("ttp");
      expect(entry.firstPartyNames, entry.providerId).not.toContain("ttp");
    }
    const social = PRIVACY_TRACKER_CURATED_V1.find((item) => item.providerId === "tiktok-social");
    expect(social?.pendingVerificationCookieNames).toEqual(["ttp"]);
  });
});

describe("T2 · recorrido integrado: observación → anotación de reconocimiento", () => {
  const observation = (overrides: Partial<PublicAuditV2BrowserObservation>): Pick<
    PublicAuditV2BrowserObservation, "observedAt" | "pageLoad" | "cookies" | "webStorage" | "thirdPartyRequests"
  > => ({ observedAt: "2026-12-24T10:00:00.000Z", pageLoad: "complete", cookies: [], webStorage: [], thirdPartyRequests: [], ...overrides });
  const cookie = (name: string, domain: string) => ({
    name, domain, secure: true, httpOnly: false, sameSite: "lax" as const, session: false, setBy: "unknown" as const,
  });

  it("anota _ttp como Pixel de TikTok en primera y tercera parte, y deja ttp sin reconocer", () => {
    const catalog = createDefaultPublicAuditTrackerCatalogV2();
    const result = annotateBrowserObservationWithRecognition(observation({
      cookies: [
        cookie("_ttp", SITE),
        cookie("_ttp", ".tiktok.com"),
        cookie("ttp", SITE),
        cookie("ttp", ".tiktok.com"),
        cookie("_ttp2", SITE),
      ],
    }), SITE, catalog);

    expect(result.cookies.map((item) => ({ name: item.name, domain: item.domain, firstParty: item.firstParty, provider: item.recognition?.providerId ?? null }))).toEqual([
      { name: "_ttp", domain: SITE, firstParty: true, provider: "tiktok-pixel" },
      { name: "_ttp", domain: ".tiktok.com", firstParty: false, provider: "tiktok-pixel" },
      { name: "ttp", domain: SITE, firstParty: true, provider: null },
      { name: "ttp", domain: ".tiktok.com", firstParty: false, provider: null },
      { name: "_ttp2", domain: SITE, firstParty: true, provider: null },
    ]);
    expect(result.cookies[0]!.recognition).toMatchObject({ origin: "curated", category: "advertising" });
    expect(result.cookies[2]!.recognition).toBeNull();
  });
});
