import { describe, expect, it } from "vitest";
import {
  ADOBE_ANALYTICS_FINDING_TEXTS,
  classifyAdobeAnalyticsRequest,
} from "./privacy-tracker-adobe-analytics.js";

const MID = "https://data.adobedc.net/b/ss/rsid/1/H.28/123?mid=12345";

describe("classifyAdobeAnalyticsRequest: hosts", () => {
  it("confirma 2o7.net, data.adobedc.net y subdominios válidos", () => {
    expect(classifyAdobeAnalyticsRequest("https://2o7.net/b/ss/rsid/1/x?mid=1")).toMatchObject({ status: "confirmed" });
    expect(classifyAdobeAnalyticsRequest("https://cuenta.2o7.net/b/ss/rsid/1/x?mid=1")).toMatchObject({ status: "confirmed" });
    expect(classifyAdobeAnalyticsRequest("https://cuenta.data.adobedc.net/b/ss/rsid/1/x?mid=1")).toMatchObject({ status: "confirmed" });
    expect(classifyAdobeAnalyticsRequest(MID)).toMatchObject({ status: "confirmed" });
  });

  it("respeta los límites del dominio: lo que no es subdominio válido no se confirma como Adobe", () => {
    for (const url of [
      "https://cuenta.2o7.net.ejemplo.com/b/ss/rsid/1/x?mid=1",
      "https://falso2o7.net/b/ss/rsid/1/x?mid=1",
      "https://evil2o7.net/b/ss/rsid/1/x?mid=1",
      "https://2o7.net.evil.test/b/ss/rsid/1/x?mid=1",
    ]) {
      expect(classifyAdobeAnalyticsRequest(url)).toMatchObject({ status: "technology_not_confirmed" });
    }
  });
});

describe("classifyAdobeAnalyticsRequest: ruta", () => {
  it("exige /b/ss/ como prefijo de ruta con algo después", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/foo/b/ss/rsid/1/x?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/other?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/?b/ss/rsid&mid=1")).toBeNull();
  });

  it("/b/ss/ exacta con identificador es indicio no confirmado", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/?mid=1")).toEqual(
      expect.objectContaining({ status: "indication_not_confirmed", providerId: "adobe-analytics" }),
    );
  });
});

describe("classifyAdobeAnalyticsRequest: identificadores", () => {
  it("reconoce mid como ECID con su literal", () => {
    const result = classifyAdobeAnalyticsRequest(MID);
    expect(result).toEqual({
      status: "confirmed",
      providerId: "adobe-analytics",
      category: "analytics",
      identifierTypes: ["ecid"],
      consentExemption: "not_presumed",
      findingTexts: [ADOBE_ANALYTICS_FINDING_TEXTS.mid],
    });
  });

  it("reconoce aid y vid con sus literales", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?aid=9")).toMatchObject({
      identifierTypes: ["legacy_visitor"],
      findingTexts: [ADOBE_ANALYTICS_FINDING_TEXTS.aid],
    });
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?vid=9")).toMatchObject({
      identifierTypes: ["implementation_visitor"],
      findingTexts: [ADOBE_ANALYTICS_FINDING_TEXTS.vid],
    });
  });

  it("no reconoce identificadores vacíos ni con otro nombre o capitalización", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?mid=")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?mid=%20")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?MID=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?midx=1")).toBeNull();
  });

  it("sin ningún identificador no reconoce", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?foo=1")).toBeNull();
  });

  it("con varios identificadores devuelve uno por tipo, en orden mid, aid, vid", () => {
    const result = classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/1/x?vid=3&aid=2&mid=1");
    expect(result).toMatchObject({ identifierTypes: ["ecid", "legacy_visitor", "implementation_visitor"] });
  });
});

describe("classifyAdobeAnalyticsRequest: dominio propio", () => {
  it("un dominio propio nunca se confirma y da tecnología no confirmada", () => {
    expect(classifyAdobeAnalyticsRequest("https://metrics.ejemplo.com/b/ss/rsid/1/x?mid=1")).toEqual(
      expect.objectContaining({ status: "technology_not_confirmed", providerId: "adobe-analytics" }),
    );
  });

  it("sin ruta /b/ss/ en un dominio propio no reconoce nada", () => {
    expect(classifyAdobeAnalyticsRequest("https://metrics.ejemplo.com/collect?mid=1")).toBeNull();
  });
});

describe("classifyAdobeAnalyticsRequest: robustez y forma", () => {
  it("nunca lanza con entradas no válidas", () => {
    for (const input of [null, undefined, 42, {}, "", "no es una url", "http://[::1"]) {
      expect(() => classifyAdobeAnalyticsRequest(input)).not.toThrow();
      expect(classifyAdobeAnalyticsRequest(input)).toBeNull();
    }
  });

  it("no expone duraciones ni presume exención", () => {
    const result = classifyAdobeAnalyticsRequest(MID);
    expect(Object.keys(result ?? {}).sort()).toEqual(
      ["category", "consentExemption", "findingTexts", "identifierTypes", "providerId", "status"],
    );
  });
});

describe("textos de hallazgo de Adobe Analytics (dictamen 23)", () => {
  it("conserva los tres literales aprobados sin valores ni URL", () => {
    expect(ADOBE_ANALYTICS_FINDING_TEXTS).toEqual({
      mid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador ECID (`mid`), utilizado por Adobe para asociar mediciones a un visitante.",
      aid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador heredado de visitante (`aid`).",
      vid: "Se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante proporcionado por la implementación (`vid`).",
    });
  });
});
