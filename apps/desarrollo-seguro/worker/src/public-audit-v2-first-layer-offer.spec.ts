import { describe, expect, it } from "vitest";
import { locatePublicAuditV2RejectControl, locatePublicAuditV2RejectControls } from "./public-audit-v2-consent-reject-locator.js";
import { isPublicAuditV2PayControlName } from "./public-audit-v2-consent-pay-vocabulary.js";
import { consolidatePublicAuditV2FirstLayerOffers, firstLayerOptions, isPublicAuditV2PartnersLabel, readPublicAuditV2FirstLayerOffer } from "./public-audit-v2-first-layer-offer.js";

const inBanner = (text: string, role: "button" | "link" = "button") => ({ role, text, consentContainer: true as const });
const DIDOMI = [
  inBanner("PAGAR Y RECHAZAR".toLowerCase().replace(/^./u, "P")),
  inBanner("Aceptar todas: Aceptar nuestro procesamiento de datos y cerrar"),
  inBanner("Configurar"),
  inBanner("Ver nuestros 889 socios", "link"),
];

describe("lectura de la oferta del primer paso", () => {
  it("lee botones literales, el orden de las opciones y el número de socios declarado", () => {
    const offer = readPublicAuditV2FirstLayerOffer(DIDOMI);
    expect(offer.buttons).toEqual([
      { option: "pay", label: "Pagar y rechazar" },
      { option: "accept", label: "Aceptar todas" },
      { option: "configure", label: "Configurar" },
    ]);
    expect(firstLayerOptions(offer)).toEqual(["accept", "configure", "pay"]);
    expect(offer.declaredPartners).toBe(889);
  });

  it("sin contexto de consentimiento no reconoce nada y sin socios devuelve null", () => {
    expect(readPublicAuditV2FirstLayerOffer([{ role: "button", text: "Pagar y rechazar", consentContainer: null }]).buttons).toEqual([]);
    expect(readPublicAuditV2FirstLayerOffer([inBanner("Aceptar todas"), inBanner("Rechazar todas")]).declaredPartners).toBeNull();
  });

  it("reconoce rechazar y configurar sin pago", () => {
    expect(firstLayerOptions(readPublicAuditV2FirstLayerOffer([inBanner("Aceptar todas"), inBanner("Rechazar todas"), inBanner("Configurar")])))
      .toEqual(["accept", "reject", "configure"]);
  });

  it("descarta etiquetas largas o con marcas y no inventa socios", () => {
    expect(readPublicAuditV2FirstLayerOffer([inBanner("x".repeat(61)), inBanner("<b>Configurar</b>")]).buttons).toEqual([]);
    expect(isPublicAuditV2PartnersLabel("Ver nuestros 889 socios")).toBe(true);
    expect(isPublicAuditV2PartnersLabel("Más de 889 socios")).toBe(false);
    expect(isPublicAuditV2PartnersLabel("Ver nuestros 0 socios")).toBe(false);
  });
});

describe("consolidación de las dos cargas", () => {
  it("conserva solo lo que ambas leyeron y descarta socios que no coinciden", () => {
    const a = readPublicAuditV2FirstLayerOffer(DIDOMI);
    const b = readPublicAuditV2FirstLayerOffer([inBanner("Aceptar todas"), inBanner("Configurar"), inBanner("Ver nuestros 890 socios", "link")]);
    const merged = consolidatePublicAuditV2FirstLayerOffers(a, b);
    expect(firstLayerOptions(merged)).toEqual(["accept", "configure"]);
    expect(merged.declaredPartners).toBeNull();
    expect(consolidatePublicAuditV2FirstLayerOffers(a, a).declaredPartners).toBe(889);
  });
});

describe("el motor nunca pulsa un botón de pago", () => {
  it.each(["Pagar y rechazar", "Pagar para rechazar", "Rechazar y pagar", "Rechazar pagando", "Pagar", "Pay and reject", "Reject and pay"])(
    "«%s» es de pago y no es un control de rechazo", (name) => {
      expect(isPublicAuditV2PayControlName(name)).toBe(true);
      const nodes = [inBanner(name)];
      expect(locatePublicAuditV2RejectControls(nodes)).toEqual({ status: "not_found" });
      expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "not_found" });
    },
  );

  it("con un botón de pago y un rechazo real, solo el rechazo es localizable", () => {
    const nodes = [inBanner("Pagar y rechazar"), inBanner("Rechazar todo"), inBanner("Aceptar todas")];
    expect(locatePublicAuditV2RejectControl(nodes)).toEqual({ status: "found", nodeIndex: 1, role: "button" });
  });

  it("el nombre accesible «Pagar y rechazar: descripción» tampoco se pulsa", () => {
    expect(locatePublicAuditV2RejectControl([inBanner("Pagar y rechazar: Suscríbete para no ver publicidad")])).toEqual({ status: "not_found" });
  });
});
