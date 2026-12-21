import { describe, expect, it } from "vitest";
import { normalizePublicAuditV2ConsentControlName } from "./public-audit-v2-consent-control-normalize.js";

describe("normalizePublicAuditV2ConsentControlName (dictamen #14, 14.2)", () => {
  it.each([
    ["Aceptar cookies", "aceptar cookies"],
    ["  ACEPTAR   COOKIES  ", "aceptar cookies"],
    ["Aceptar las cookies", "aceptar cookies"],
    ["Aceptar todas las cookies", "aceptar todas cookies"],
    ["Configuración de cookies", "configuracion de cookies"],
    ["Gestionar las cookies.", "gestionar cookies"],
    ["¿Confirmar selección?", "confirmar seleccion"],
    ["Guardar-preferencias", "guardar preferencias"],
    ["Accept the cookies!", "accept cookies"],
    ["Save choices", "save choices"],
  ])("«%s» se normaliza a «%s»", (input, expected) => {
    expect(normalizePublicAuditV2ConsentControlName(input)).toBe(expected);
  });

  it("no hay coincidencias parciales: «No aceptar cookies» conserva la negación", () => {
    expect(normalizePublicAuditV2ConsentControlName("No aceptar cookies")).toBe("no aceptar cookies");
  });

  it("las preposiciones se conservan («de» no es artículo)", () => {
    expect(normalizePublicAuditV2ConsentControlName("Configuración de las cookies")).toBe("configuracion de cookies");
  });

  it("un texto vacío o solo de puntuación queda vacío", () => {
    expect(normalizePublicAuditV2ConsentControlName("  ¡!  ")).toBe("");
    expect(normalizePublicAuditV2ConsentControlName("")).toBe("");
  });
});
