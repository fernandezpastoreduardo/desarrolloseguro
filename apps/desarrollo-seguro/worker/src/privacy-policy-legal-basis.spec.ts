import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const policy = readFileSync(new URL("../../../../desarrollo-seguro/politica-de-privacidad.html", import.meta.url), "utf8");

describe("política de privacidad", () => {
  it("declara una sola vez la base jurídica de la conservación de evidencia", () => {
    expect(policy.split("La base jurídica de esta conservación es").length - 1).toBe(1);
  });
});
