import { describe, expect, it } from "vitest";
import { formatPublicDate } from "./public-date-format.js";

describe("formatPublicDate", () => {
  it("formats valid values in Spanish with Madrid time", () => {
    expect(formatPublicDate("2026-11-29T10:00:00.000Z")).toBe("29 nov 2026, 11:00");
  });

  it("returns the existing fallback for invalid values", () => {
    expect(formatPublicDate("not-a-date")).toBe("Fecha no disponible");
  });
});
