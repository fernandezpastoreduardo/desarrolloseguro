import { describe, expect, it } from "vitest";
import {
  ADOBE_ANALYTICS_BASE_TEXT,
  ADOBE_ANALYTICS_ECID_TEXT,
  ADOBE_ANALYTICS_FINDING_TEXT,
  classifyAdobeAnalyticsRequest,
} from "./privacy-tracker-adobe-analytics.js";

describe("classifyAdobeAnalyticsRequest", () => {
  it("reconoce con confianza alta data.adobedc.net y 2o7.net en /b/ss/ con mid no vacío", () => {
    const expected = {
      providerId: "adobe-analytics",
      category: "analytics",
      identifierType: "ecid",
      consentExemption: "not_presumed",
      confidence: "high",
    };
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0/H.28/123?mid=12345")).toEqual(expected);
    expect(classifyAdobeAnalyticsRequest("https://2o7.net/b/ss/rsid/0/H.28/123?mid=12345")).toEqual(expected);
  });

  it("no reconoce sin mid o con mid vacío", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?aid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?mid=")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?mid=%20")).toBeNull();
  });

  it("no reconoce aid ni vid sin mid", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?aid=1&vid=2")).toBeNull();
  });

  it("no reconoce otro host ni subdominios no acreditados", () => {
    expect(classifyAdobeAnalyticsRequest("https://www.2o7.net/b/ss/rsid/0?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://x.data.adobedc.net/b/ss/rsid/0?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://2o7.net.evil.test/b/ss/rsid/0?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://evil2o7.net/b/ss/rsid/0?mid=1")).toBeNull();
  });

  it("no reconoce otra ruta del mismo host", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/other?mid=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/?mid=1")).toBeNull();
  });

  it("no reconoce el parámetro con otro nombre o distinta capitalización", () => {
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?MID=1")).toBeNull();
    expect(classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?midx=1")).toBeNull();
  });

  it("nunca lanza con entradas no válidas", () => {
    for (const input of [null, undefined, 42, {}, "", "no es una url", "http://[::1"]) {
      expect(() => classifyAdobeAnalyticsRequest(input)).not.toThrow();
      expect(classifyAdobeAnalyticsRequest(input)).toBeNull();
    }
  });

  it("no expone duraciones en la clasificación", () => {
    const result = classifyAdobeAnalyticsRequest("https://data.adobedc.net/b/ss/rsid/0?mid=1");
    expect(Object.keys(result ?? {}).sort()).toEqual(
      ["category", "confidence", "consentExemption", "identifierType", "providerId"],
    );
  });
});

describe("textos de hallazgo de Adobe Analytics", () => {
  it("conserva el literal base del dictamen 22 sin valores ni URL", () => {
    expect(ADOBE_ANALYTICS_BASE_TEXT).toBe(
      "Durante el análisis se observó una petición asociada a Adobe Analytics que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial de Adobe, este identificador permite asociar las mediciones de actividad a un mismo visitante.",
    );
  });

  it("conserva la frase ECID y la une al literal base", () => {
    expect(ADOBE_ANALYTICS_ECID_TEXT).toBe(
      "El identificador observado corresponde al tipo Experience Cloud ID (ECID), documentado por Adobe para la identificación de visitantes.",
    );
    expect(ADOBE_ANALYTICS_FINDING_TEXT).toBe(`${ADOBE_ANALYTICS_BASE_TEXT} ${ADOBE_ANALYTICS_ECID_TEXT}`);
  });
});
