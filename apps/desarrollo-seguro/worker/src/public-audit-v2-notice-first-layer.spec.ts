/** Señal de la primera capa: rechazo, aviso leído entero y su consolidación en dos cargas (control L4). */
import { describe, expect, it } from "vitest";
import { noticeFirstLayerOf, noticeProbeOptionsOf } from "./public-audit-v2-notice-probe-options.js";
import { PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES } from "./public-audit-v2-consent-control-vocabulary.js";

const of = (texts: string[], flags: { readComplete?: boolean; rejectDomId?: boolean } = {}) =>
  noticeFirstLayerOf(texts, { readComplete: true, rejectDomId: false, ...flags });

describe("primera capa del aviso", () => {
  it.each([
    [["Aceptar todas", "Rechazar"], "clear"],
    [["Aceptar todas", "Solo necesarias"], "clear"],
    [["Aceptar todas", "Solo las esenciales"], "clear"],
    [["Aceptar", "Continuar sin aceptar"], "clear"],
    [["Aceptar todas", "Solo funcionales", "Configurar"], "functional_only"],
    [["Aceptar todas", "Solo cookies técnicas"], "technical_only"],
    [["Aceptar todas", "Rechazar las que no quiero"], "unclear"],
    [["Aceptar todas", "Configurar"], "none"],
  ])("%j: %s", (texts, rejection) => {
    expect(of(texts).rejection).toBe(rejection);
  });

  it("un identificador de rechazo conocido cuenta como rechazo claro aunque su texto no esté en la lista", () => {
    expect(of(["Aceptar todas", "Las no necesarias fuera"], { rejectDomId: true }).rejection).toBe("clear");
  });
  it("lectura incompleta y aviso informativo", () => {
    expect(of(["Aceptar"], { readComplete: false }).readComplete).toBe(false);
    expect(of(["Entendido"]).acknowledgeOnly).toBe(true);
    expect(of(["Aceptar", "Entendido"]).acknowledgeOnly).toBe(false);
  });
  it("«Solo esenciales» es una opción de rechazo; «Solo técnicas» no", () => {
    expect(noticeProbeOptionsOf(["Aceptar todas", "Solo esenciales"])).toEqual(["accept", "reject"]);
    expect(noticeProbeOptionsOf(["Aceptar todas", "Solo técnicas"])).toEqual(["accept"]);
  });
});

describe("«Aceptar todas»: solo un aceptar global reconocido, nunca uno por finalidad", () => {
  it.each(PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES.map((name) => [name]))("%s es un aceptar global", (name) => {
    expect(noticeProbeOptionsOf([name])).toEqual(["accept"]);
  });
  it.each([
    "Aceptar necesarias", "Aceptar solo necesarias", "Aceptar cookies necesarias", "Aceptar esenciales",
    "Aceptar funcionales", "Aceptar solo funcionales", "Aceptar cookies técnicas", "Aceptar analíticas",
    "Aceptar cookies analíticas", "Aceptar publicidad", "Aceptar selección", "Aceptar las seleccionadas",
    "Accept necessary cookies", "Accept analytics", "Allow essential cookies", "Accept selection",
  ])("%s no lo es", (name) => {
    expect(noticeProbeOptionsOf([name])).not.toContain("accept");
  });
  it.each([
    "Aceptar necesarias", "Aceptar cookies necesarias", "Permitir esenciales", "Aceptar funcionales",
    "Aceptar cookies técnicas", "Accept necessary cookies", "Allow essential cookies",
  ])("junto a «Aceptar todas», «%s» parece un rechazo: dudoso, nunca un fallo", (name) => {
    expect(of(["Aceptar todas", name]).rejection).toBe("unclear");
  });
  it("una categoría suelta del panel no convierte la capa en dudosa", () => {
    expect(of(["Aceptar todas", "Necesarias", "Funcionales", "Aceptar analíticas", "Configurar"]).rejection).toBe("none");
  });
});
