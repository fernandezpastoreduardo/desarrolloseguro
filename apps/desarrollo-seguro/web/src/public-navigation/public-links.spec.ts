import { describe, expect, it } from "vitest";
import { httpsUrlOrUndefined } from "./public-links.js";

describe("httpsUrlOrUndefined", () => {
  it("acepta URLs https absolutas y devuelve el valor original", () => {
    expect(httpsUrlOrUndefined("https://desarrolloseguro.org/politica#x")).toBe("https://desarrolloseguro.org/politica#x");
  });

  it.each([
    ["javascript:", "javascript:alert(1)"],
    ["javascript con mayúsculas y espacios", "  JavaScript:alert(1)"],
    ["data:", "data:text/html,<script>alert(1)</script>"],
    ["http:", "http://example.org/fuente"],
    ["cadena vacía", ""],
    ["solo espacios", "   "],
    ["ruta relativa", "/app/?report=1"],
    ["mal formada", "https://"],
    ["ausente (null)", null],
    ["ausente (undefined)", undefined],
  ])("rechaza %s", (_label, value) => {
    expect(httpsUrlOrUndefined(value)).toBeUndefined();
  });
});
