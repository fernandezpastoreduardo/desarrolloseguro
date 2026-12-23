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
      expect(entry.domIds.length + entry.observedControls.length + entry.containers.length).toBeGreaterThan(0);
    }
  });

  it("cada contenedor tiene cita literal con su identificador y fecha de verificación", () => {
    for (const entry of CMP_SIGNATURE_CATALOG) {
      for (const container of entry.containers) {
        expect(container.quote).toContain(container.domId);
        expect(container.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      }
    }
  });

  it("un contenedor de documentación oficial tiene fuente https; uno observado no declara URL", () => {
    for (const entry of CMP_SIGNATURE_CATALOG) {
      for (const container of entry.containers) {
        if (container.sourceType === "official_documentation") {
          expect(container.source).toMatch(/^https:\/\//u);
        } else {
          expect(container.sourceType).toBe("observed_real_deployment");
          expect("source" in container).toBe(false);
        }
      }
    }
  });

  it("cada control observado tiene texto literal, fuente observada y fecha de verificación", () => {
    for (const entry of CMP_SIGNATURE_CATALOG) {
      for (const control of entry.observedControls) {
        expect(control.domId.length).toBeGreaterThan(0);
        expect(control.quote.length).toBeGreaterThan(0);
        expect(control.sourceType).toBe("observed_real_deployment");
        expect("source" in control).toBe(false);
        expect(control.verifiedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      }
    }
  });

  it("los tres botones de Cookiebot observados se registran con su texto literal", () => {
    const cookiebot = CMP_SIGNATURE_CATALOG.find((entry) => entry.id === "cookiebot");
    expect(cookiebot?.observedControls).toEqual([
      {
        domId: "CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll",
        quote: "Permitir todas",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
      {
        domId: "CybotCookiebotDialogBodyLevelButtonCustomize",
        quote: "Personalizar",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
      {
        domId: "CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection",
        quote: "Permitir la selección",
        sourceType: "observed_real_deployment",
        verifiedOn: "2026-12-23",
      },
    ]);
  });

  it("el contenedor observado de Cookiebot se registra como observado en un despliegue real", () => {
    const cookiebot = CMP_SIGNATURE_CATALOG.find((entry) => entry.id === "cookiebot");
    const wrapper = cookiebot?.containers.find((container) => container.domId === "CybotCookiebotDialogBodyButtonsWrapper");
    expect(wrapper).toMatchObject({
      sourceType: "observed_real_deployment",
      verifiedOn: "2026-12-23",
    });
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

  it("reconoce el envoltorio de botones de Cookiebot observado en despliegue real", () => {
    expect(findCmpIdsByDomId("CybotCookiebotDialogBodyButtonsWrapper")).toEqual(["cookiebot"]);
  });

  it("reconoce los botones observados de Cookiebot (aceptar, personalizar, selección), sin distinguir mayúsculas", () => {
    expect(findCmpIdsByDomId("CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll")).toEqual(["cookiebot"]);
    expect(findCmpIdsByDomId("cybotcookiebotdialogbodylevelbuttoncustomize")).toEqual(["cookiebot"]);
    expect(findCmpIdsByDomId("CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection")).toEqual(["cookiebot"]);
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
    expect(domIds).toEqual(
      expect.arrayContaining([
        "onetrust-reject-all-handler",
        "onetrust-banner-sdk",
        "iubenda-cs-banner",
        "cybotcookiebotdialogbodylevelbuttonleveloptinallowall",
        "cybotcookiebotdialogbodylevelbuttoncustomize",
        "cybotcookiebotdialogbodylevelbuttonleveloptinallowallselection",
      ]),
    );
    expect(domIds.every((domId) => domId === domId.toLowerCase())).toBe(true);
  });
});
