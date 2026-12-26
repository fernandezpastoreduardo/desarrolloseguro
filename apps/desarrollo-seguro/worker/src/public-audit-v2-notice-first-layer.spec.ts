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
    ["Accept necessary cookies", "necessary_only"], ["Funcionales", "functional_only"],
  ])("«%s» es un sustituto (%s) y sale con su nombre de la lista cerrada", (name, rejection) => {
    expect(of(["Aceptar todas", name.toUpperCase()])).toMatchObject({ rejection, substitute: name });
  });
  it.each(["Només necessàries", "Només les galetes essencials", "Só as necesarias", "Só cookies esenciais",
    "Beharrezkoak soilik", "Soilik beharrezkoak", "Uniquement nécessaires", "Apenas os necessários"])(
    "«%s», traducción de «solo necesarias»: rechazo válido", (name) => {
      expect(of(["Aceptar todas", name]).rejection).toBe("clear");
    });
  it("el identificador de rechazo no convierte un sustituto en rechazo claro", () => {
    expect(of(["Aceptar todas", "Aceptar necesarias"], { rejectDomId: true }).rejection).toBe("necessary_only");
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
  it("una categoría suelta del panel nunca da por sí sola un fallo: cuenta como sustituto", () => {
    expect(of(["Aceptar todas", "Necesarias", "Funcionales", "Aceptar analíticas", "Configurar"]).rejection)
      .toBe("necessary_only");
  });
});

describe("«none» exige que no quede ningún control sin clasificar", () => {
  it.each([
    "Disagree", "No, gracias", "No consentir", "Desactivar todas", "Desactivar todo", "No, thanks", "Opt out",
    "Continuar sin publicidad", "Guardar selección", "Aquí", "Gestionar mis opciones",
  ])("«Aceptar» + «%s»: unclear", (text) => {
    expect(of(["Aceptar", text]).rejection).toBe("unclear");
    expect(of(["Aceptar todas", "Configurar", text]).rejection).toBe("unclear");
  });
  it.each([
    [["Aceptar todas"]],
    [["Aceptar todas", "Configurar"]],
    [["Aceptar", "Política de cookies", "Política de privacidad", "Aviso legal", "Más información"]],
    [["Aceptar", "Configurar", "Ver nuestros 889 socios", "Lista de proveedores"]],
    [["Accept all", "Cookie settings", "Privacy Policy", "Learn more", "Our partners"]],
    [["Acceptar tot", "Configurar galetes", "Política de galetes", "Més informació"]],
    [["Aceptar", "×"]],
    [["Aceptar", "Cerrar"]],
    [["Entendido"]],
    [["OK", "Leer más"]],
    [["Aceptar", "Suscríbete"]],
    [["Aceptar", "Ver la política de cookies", "ES"]],
  ])("sigue siendo none: %j", (texts) => {
    expect(of(texts).rejection).toBe("none");
  });
});

describe("encargo L4: «Aceptar» con un posible rechazo nunca da «none»", () => {
  const cases = ["No, gracias", "No consiento", "No permitir", "No estoy de acuerdo", "Bloquear cookies", "Disagree",
    "Do not consent", "Weigeren", "Odrzuć"];
  it.each(cases.flatMap((text) => [["Aceptar", text], ["Aceptar todo", text]]))("«%s» y «%s»", (accept, text) => {
    expect(noticeFirstLayerOf([accept, text], { readComplete: true, rejectDomId: false }).rejection).not.toBe("none");
  });
});
