import { describe, expect, it } from "vitest";
import { normalizePublicAuditV2ControlName } from "./public-audit-v2-consent-reject-normalize.js";

describe("normalizePublicAuditV2ControlName", () => {
  it.each([
    ["Rechazar", "rechazar"],
    ["  Rechazar   todo  ", "rechazar todo"],
    ["Rechazar\n\tcookies", "rechazar cookies"],
    ["Aceptar", "aceptar"],
  ])("normalizes %j to %j", (input, expected) => {
    expect(normalizePublicAuditV2ControlName(input)).toBe(expected);
  });

  it("removes accents and diacritics so that accented and plain names compare equal", () => {
    expect(normalizePublicAuditV2ControlName("Rechazó Ñandú")).toBe("rechazo nandu");
    expect(normalizePublicAuditV2ControlName("Configuración")).toBe(normalizePublicAuditV2ControlName("Configuracion"));
  });

  it("trims trailing punctuation one character at a time", () => {
    expect(normalizePublicAuditV2ControlName("Rechazar todo.")).toBe("rechazar todo");
    expect(normalizePublicAuditV2ControlName("¿Rechazar?!")).toBe("¿rechazar");
    expect(normalizePublicAuditV2ControlName("Rechazar...  ")).toBe("rechazar");
  });

  it("keeps punctuation that is not at the end", () => {
    expect(normalizePublicAuditV2ControlName("Rechazar, configurar")).toBe("rechazar, configurar");
    expect(normalizePublicAuditV2ControlName("Gestionar (opciones) más")).toBe("gestionar (opciones) mas");
  });

  it("removes trailing punctuation outside the BMP, which takes two UTF-16 units", () => {
    // U+10100 AEGEAN WORD SEPARATOR LINE is a Po character stored as a surrogate pair.
    expect(normalizePublicAuditV2ControlName("Rechazar \u{10100}")).toBe("rechazar");
  });

  it("keeps trailing symbols that are not punctuation", () => {
    expect(normalizePublicAuditV2ControlName("Rechazar €")).toBe("rechazar €");
    expect(normalizePublicAuditV2ControlName("Rechazar 😀")).toBe("rechazar 😀");
  });

  it("returns an empty string when only punctuation remains", () => {
    expect(normalizePublicAuditV2ControlName("...")).toBe("");
    expect(normalizePublicAuditV2ControlName("")).toBe("");
  });
});
