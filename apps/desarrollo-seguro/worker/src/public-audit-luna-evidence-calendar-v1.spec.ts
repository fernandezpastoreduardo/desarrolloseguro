import { describe, expect, it } from "vitest";
import {
  addUtcMonthsV1,
  laterUtcInstantV1,
  parseCanonicalUtcInstantV1,
  PublicAuditLunaCalendarErrorV1,
} from "./public-audit-luna-evidence-calendar-v1.js";

function errorCodeOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof PublicAuditLunaCalendarErrorV1) return error.code;
    throw error;
  }
  throw new Error("se esperaba un error");
}

describe("cómputo de meses de fecha a fecha (dictamen #13 §3.b)", () => {
  it.each([
    ["29/02/2028 + 12 meses", "2028-02-29T00:00:00.000Z", 12, "2029-02-28T00:00:00.000Z"],
    ["29/02/2028 + 36 meses", "2028-02-29T00:00:00.000Z", 36, "2031-02-28T00:00:00.000Z"],
    ["31/01/2027 + 1 mes", "2027-01-31T00:00:00.000Z", 1, "2027-02-28T00:00:00.000Z"],
    ["31/03/2027 + 1 mes", "2027-03-31T00:00:00.000Z", 1, "2027-04-30T00:00:00.000Z"],
    ["31/12/2026 + 36 meses", "2026-12-31T00:00:00.000Z", 36, "2029-12-31T00:00:00.000Z"],
  ])("ejemplo del dictamen: %s", (_label, origin, months, expected) => {
    expect(addUtcMonthsV1(origin, months)).toBe(expected);
  });

  it("suma el total de meses de una vez: 31/01 + 2 meses es 31/03, no 28/03 por sumas sucesivas", () => {
    expect(addUtcMonthsV1("2027-01-31T00:00:00.000Z", 2)).toBe("2027-03-31T00:00:00.000Z");
  });

  it("cae en 29/02 en un año bisiesto cuando el origen es 31/01", () => {
    expect(addUtcMonthsV1("2028-01-31T00:00:00.000Z", 1)).toBe("2028-02-29T00:00:00.000Z");
  });

  it("conserva la hora y los milisegundos a través del cambio de año", () => {
    expect(addUtcMonthsV1("2026-11-15T23:59:59.999Z", 3)).toBe("2027-02-15T23:59:59.999Z");
  });

  it("0 meses devuelve el mismo instante", () => {
    expect(addUtcMonthsV1("2026-12-21T10:00:00Z", 0)).toBe("2026-12-21T10:00:00.000Z");
  });

  it.each([
    ["negativo", -1],
    ["fraccionario", 1.5],
    ["NaN", Number.NaN],
    ["infinito", Number.POSITIVE_INFINITY],
  ])("rechaza un número de meses %s", (_label, months) => {
    expect(errorCodeOf(() => addUtcMonthsV1("2026-12-21T10:00:00Z", months))).toBe("invalid_months");
  });

  it("rechaza un instante no canónico al sumar meses", () => {
    expect(errorCodeOf(() => addUtcMonthsV1("2026-12-21", 1))).toBe("invalid_instant");
  });
});

describe("validación de instantes UTC canónicos", () => {
  it.each([
    ["con milisegundos", "2026-12-21T10:00:00.123Z", true],
    ["sin milisegundos", "2026-12-21T10:00:00Z", true],
    ["30 de febrero", "2026-02-30T00:00:00Z", false],
    ["desfase distinto de Z", "2026-12-21T10:00:00+01:00", false],
    ["solo fecha", "2026-12-21", false],
    ["hora inexistente", "2026-12-21T25:00:00Z", false],
    ["minúscula", "2026-12-21t10:00:00z", false],
    ["no textual", 1_766_300_000_000, false],
  ])("%s", (_label, value, valid) => {
    expect(parseCanonicalUtcInstantV1(value) !== null).toBe(valid);
  });
});

describe("instante posterior", () => {
  it("devuelve el más tardío de dos instantes", () => {
    expect(laterUtcInstantV1("2029-02-28T00:00:00.000Z", "2030-01-01T00:00:00.000Z")).toBe(
      "2030-01-01T00:00:00.000Z",
    );
    expect(laterUtcInstantV1("2030-01-01T00:00:00.000Z", "2029-02-28T00:00:00.000Z")).toBe(
      "2030-01-01T00:00:00.000Z",
    );
  });

  it("rechaza un instante no canónico", () => {
    expect(errorCodeOf(() => laterUtcInstantV1("nope", "2030-01-01T00:00:00.000Z"))).toBe("invalid_instant");
  });
});
