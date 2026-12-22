import { describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_LUNA_ADDRESS_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_CONFIDENTIAL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_IDENTIFIER_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NAME_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PERSONAL_DATA_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1,
  PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1,
} from "./public-audit-luna-evidence-labels-v1.js";

describe("etiquetas de enmascarado (dictamen #14 §4.a)", () => {
  it("son exactamente las ocho etiquetas entre corchetes, en el orden de la tabla", () => {
    expect(PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1).toEqual([
      "[CORREO ENMASCARADO]",
      "[TELÉFONO ENMASCARADO]",
      "[DATO NUMÉRICO ENMASCARADO]",
      "[NOMBRE ENMASCARADO]",
      "[DIRECCIÓN ENMASCARADA]",
      "[IDENTIFICADOR ENMASCARADO]",
      "[DATO CONFIDENCIAL ENMASCARADO]",
      "[DATO PERSONAL ENMASCARADO]",
    ]);
  });

  it("cada constante nombrada coincide con su posición en la lista", () => {
    expect(PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1).toEqual([
      PUBLIC_AUDIT_LUNA_EMAIL_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_PHONE_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_NUMERIC_DATA_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_NAME_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_ADDRESS_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_IDENTIFIER_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_CONFIDENTIAL_PLACEHOLDER_V1,
      PUBLIC_AUDIT_LUNA_PERSONAL_DATA_PLACEHOLDER_V1,
    ]);
  });

  it("ninguna etiqueta queda sin corchetes", () => {
    for (const label of PUBLIC_AUDIT_LUNA_PLACEHOLDERS_V1) {
      expect(label.startsWith("[")).toBe(true);
      expect(label.endsWith("]")).toBe(true);
    }
  });
});
