import { describe, expect, it } from "vitest";
import { READ_LIMIT_EXCEEDED_MESSAGE } from "./public-audit-v2-cookie-policy-page-port.js";

describe("motivo read_limit_exceeded", () => {
  it("fija el texto acordado con el desarrollador (2026-12-21)", () => {
    expect(READ_LIMIT_EXCEEDED_MESSAGE).toBe("La lectura superó el tiempo o el número de peticiones permitidos");
  });
});
