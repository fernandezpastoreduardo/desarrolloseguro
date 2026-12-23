import { describe, expect, it } from "vitest";
import {
  CMP_SIGNATURE_CATALOG,
  CMP_SIGNATURE_CATALOG_VERSION,
  findCmpIdsByDomId,
  listCmpCatalogDomIds,
} from "./public-audit-v2-cmp-signature-catalog.js";

describe("catálogo de CMP: entradas", () => {
  it("cada entrada cita una fuente https y tiene controles o contenedores", () => {
    for (const entry of CMP_SIGNATURE_CATALOG) {
      expect(entry.source).toMatch(/^https:\/\//u);
      expect(entry.domIds.length + entry.containers.length).toBeGreaterThan(0);
    }
  });

  it("cada contenedor tiene fuente https, cita literal con su identificador y fecha de verificación", () => {
    for (const entry of CMP_SIGNATURE_CATALOG) {
      for (const container of entry.containers) {
        expect(container.source).toMatch(/^https:\/\//u);
        expect(container.quote).toContain(container.domId);
        expect(container.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      }
    }
  });

  it("la versión del catálogo está en formato fecha.número", () => {
    expect(CMP_SIGNATURE_CATALOG_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/u);
  });
});

describe("catálogo de CMP: reconocimiento", () => {
  it("reconoce los contenedores documentados, sin distinguir mayúsculas", () => {
    expect(findCmpIdsByDomId("onetrust-banner-sdk")).toEqual(["onetrust"]);
    expect(findCmpIdsByDomId("ONETRUST-CONSENT-SDK")).toEqual(["onetrust"]);
    expect(findCmpIdsByDomId("iubenda-cs-banner")).toEqual(["iubenda"]);
  });

  it("sigue reconociendo los controles documentados", () => {
    expect(findCmpIdsByDomId("onetrust-reject-all-handler")).toEqual(["onetrust"]);
    expect(findCmpIdsByDomId("CybotCookiebotDialogBodyButtonDecline")).toEqual(["cookiebot"]);
  });

  it("reconoce el contenedor de Cookiebot documentado, sin distinguir mayúsculas", () => {
    expect(findCmpIdsByDomId("CybotCookiebotDialog")).toEqual(["cookiebot"]);
    expect(findCmpIdsByDomId("cybotcookiebotdialog")).toEqual(["cookiebot"]);
  });

  it("no reconoce identificadores no documentados en fuentes verificadas", () => {
    expect(findCmpIdsByDomId("CybotCookiebotDialogBody")).toEqual([]);
    expect(findCmpIdsByDomId("iubenda-cs-container")).toEqual([]);
    expect(findCmpIdsByDomId("onetrust-pc-sdk")).toEqual([]);
  });

  it("resuelve identificadores sin coincidencia a lista vacía", () => {
    expect(findCmpIdsByDomId("elemento-inexistente")).toEqual([]);
  });

  it("la lista de captura incluye controles y contenedores en minúsculas", () => {
    const domIds = listCmpCatalogDomIds();
    expect(domIds).toEqual(expect.arrayContaining(["onetrust-reject-all-handler", "onetrust-banner-sdk", "iubenda-cs-banner"]));
    expect(domIds.every((domId) => domId === domId.toLowerCase())).toBe(true);
  });
});
