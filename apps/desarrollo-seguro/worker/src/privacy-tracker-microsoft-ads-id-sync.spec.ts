import { describe, expect, it } from "vitest";
import {
  classifyMicrosoftAdsIdSyncRequest,
  MICROSOFT_ADS_ID_SYNC_FINDING_TEXT,
} from "./privacy-tracker-microsoft-ads-id-sync.js";

describe("classifyMicrosoftAdsIdSyncRequest", () => {
  it("reconoce con confianza alta c.bing.com/c.gif con vid y Red3 no vacíos", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vid=abc123&Red3=1")).toEqual({
      providerId: "microsoft-ads",
      category: "advertising",
      confidence: "high",
    });
  });

  it("reconoce como candidata cuando solo está vid", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vid=abc123")).toEqual({
      providerId: "microsoft-ads",
      category: "advertising",
      confidence: "candidate",
    });
  });

  it("no reconoce sin vid o con vid vacío", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?Red3=1")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vid=&Red3=1")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vid=%20&Red3=1")).toBeNull();
  });

  it("no reconoce otra ruta del mismo host", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/other.gif?vid=abc")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif/extra?vid=abc")).toBeNull();
  });

  it("no reconoce cualquier bing.com ni dominios que solo terminan igual", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://www.bing.com/c.gif?vid=abc&Red3=1")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://bing.com/c.gif?vid=abc&Red3=1")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com.evil.test/c.gif?vid=abc&Red3=1")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://evilc.bing.com/c.gif?vid=abc&Red3=1")).toBeNull();
  });

  it("no reconoce el parámetro con otro nombre o distinta capitalización", () => {
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?VID=abc")).toBeNull();
    expect(classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vidx=abc")).toBeNull();
  });

  it("nunca lanza con entradas no válidas", () => {
    for (const input of [null, undefined, 42, {}, "", "no es una url", "http://[::1"]) {
      expect(() => classifyMicrosoftAdsIdSyncRequest(input)).not.toThrow();
      expect(classifyMicrosoftAdsIdSyncRequest(input)).toBeNull();
    }
  });

  it("no expone duraciones en la clasificación", () => {
    const result = classifyMicrosoftAdsIdSyncRequest("https://c.bing.com/c.gif?vid=abc&Red3=1");
    expect(Object.keys(result ?? {}).sort()).toEqual(["category", "confidence", "providerId"]);
  });
});

describe("MICROSOFT_ADS_ID_SYNC_FINDING_TEXT", () => {
  it("conserva el literal del dictamen 22 sin valores ni URL", () => {
    expect(MICROSOFT_ADS_ID_SYNC_FINDING_TEXT).toBe(
      "Durante el análisis se observó una petición a un servicio de Microsoft Advertising que incluía un identificador de visitante, antes de que se realizara ninguna elección sobre cookies. Según la documentación oficial del proveedor, este mecanismo se utiliza para la sincronización de identificadores, la creación de audiencias y el remarketing.",
    );
  });
});
