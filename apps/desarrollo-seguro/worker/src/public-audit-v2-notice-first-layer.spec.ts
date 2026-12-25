/** Señal de la primera capa: rechazo, aviso leído entero y su consolidación en dos cargas (control L4). */
import { describe, expect, it } from "vitest";
import { noticeFirstLayerOf, noticeProbeOptionsOf } from "./public-audit-v2-notice-probe-options.js";
import { PUBLIC_AUDIT_V2_ACCEPT_CONTROL_NAMES } from "./public-audit-v2-consent-control-vocabulary.js";

const of = (texts: string[], flags: { readComplete?: boolean; rejectDomId?: boolean } = {}) =>
  noticeFirstLayerOf(texts, { readComplete: true, rejectDomId: false, ...flags });

describe("primera capa del aviso", () => {
  it.each([
    [["Aceptar todas", "Rechazar"], "clear"],
    [["Aceptar todas", "Solo necesarias"], "necessary_only"],
    [["Aceptar todas", "Solo las esenciales"], "necessary_only"],
    [["Aceptar todas", "Aceptar solo necesarias"], "necessary_only"],
    [["Aceptar todas", "Rechazar", "Solo necesarias"], "clear"],
    [["Aceptar todas", "Rechazar no esenciales"], "clear"],
    [["Aceptar todas", "Nur notwendige Cookies"], "unclear"],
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
  it("un sustituto de «Rechazar» no es una opción de rechazo añadida por su nombre", () => {
    expect(noticeProbeOptionsOf(["Aceptar todas", "Solo esenciales"])).toEqual(["accept"]);
    expect(noticeProbeOptionsOf(["Aceptar todas", "Solo técnicas"])).toEqual(["accept"]);
  });
  it.each([
    ["Aceptar necesarias", "necessary_only"], ["Permitir esenciales", "necessary_only"],
    ["Aceptar funcionales", "functional_only"], ["Aceptar cookies técnicas", "technical_only"],
    ["Accept necessary cookies", "necessary_only"], ["Solo las necesarias", "necessary_only"],
  ])("«%s» es un sustituto (%s) y sale con su nombre de la lista cerrada", (name, rejection) => {
    expect(of(["Aceptar todas", name.toUpperCase()])).toMatchObject({ rejection, substitute: name });
  });
  it.each(["Només necessàries", "Només les galetes essencials", "Só as necesarias", "Só cookies esenciais",
    "Beharrezkoak soilik", "Soilik beharrezkoak", "Uniquement nécessaires", "Apenas os necessários"])(
    "«%s», en otra lengua y fuera de la lista: dudoso, nunca un fallo ni un rechazo claro", (name) => {
      expect(of(["Aceptar todas", name]).rejection).toBe("unclear");
      expect(of(["Aceptar todas", name], { rejectDomId: true }).rejection).toBe("unclear");
    });
  it("el identificador de rechazo no convierte un sustituto en rechazo claro", () => {
    expect(of(["Aceptar todas", "Solo necesarias"], { rejectDomId: true }).rejection).toBe("necessary_only");
  });
  it("sin sustituto no se publica ningún nombre", () => {
    expect(of(["Aceptar todas", "Rechazar"])).not.toHaveProperty("substitute");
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
  it("una categoría suelta del panel no convierte la capa en dudosa", () => {
    expect(of(["Aceptar todas", "Necesarias", "Funcionales", "Aceptar analíticas", "Configurar"]).rejection).toBe("none");
  });
});
