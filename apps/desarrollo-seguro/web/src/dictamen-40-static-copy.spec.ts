// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const home = readFileSync(new URL("../../../../desarrollo-seguro/index.html", import.meta.url), "utf8");

describe("Cinta de la home (dictamen 40, B1)", () => {
  it("sustituye «sin base legal» por el literal aprobado, en las dos copias de la cinta", () => {
    expect(home).not.toMatch(/sin base legal/iu);
    expect(home).not.toMatch(/Correcto/u);
    expect(home.match(/home-ticker__hidden">Configuración observada: correcta para esta comprobación\.<\/span>/gu)).toHaveLength(8);
    expect(home.match(/<\/strong> · No se ha identificado una base jurídica declarada para el tratamiento observado\.<\/li>/gu)).toHaveLength(2);
  });
});
