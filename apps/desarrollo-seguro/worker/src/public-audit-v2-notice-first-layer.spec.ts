/** Señal de la primera capa: rechazo, aviso leído entero y su consolidación en dos cargas (control L4). */
import { describe, expect, it } from "vitest";
import { noticeFirstLayerOf, noticeProbeOptionsOf } from "./public-audit-v2-notice-probe-options.js";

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
