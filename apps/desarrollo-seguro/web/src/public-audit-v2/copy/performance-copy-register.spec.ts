import { describe, expect, it } from "vitest";

// Este paquete no declara tipos de Node: se tipa a mano lo mínimo de node:fs. Vitest se ejecuta desde apps/desarrollo-seguro/web.
interface NodeFs {
  readFileSync(path: string, encoding: "utf8"): string;
}
const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as NodeFs;
const LIST = fs.readFileSync("../../../agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md", "utf8");
const HEADING = "## Bloque «Cuánto tarda en cargar» (F1/F1b)";

function sectionBody(): string {
  const start = LIST.indexOf(HEADING);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = LIST.slice(start + HEADING.length);
  const next = rest.search(/^## /mu);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}

describe("lista de textos a comprobar por el abogado: bloque de rendimiento", () => {
  it("la sección existe y declara que no quedan textos pendientes (dictamen n.º 18)", () => {
    expect(sectionBody()).toBe("Sin textos pendientes: aprobados por el dictamen n.º 18.");
  });

  it("la sección no tiene filas de tabla: todo texto pendiente tendría que listarse con su Id", () => {
    expect(sectionBody()).not.toMatch(/^\|/mu);
  });

  it("el código ya no conserva textos provisionales del bloque", () => {
    const source = fs.readFileSync("src/public-audit-v2/copy/performance-copy.ts", "utf8");
    expect(source).not.toMatch(/PROVISIONAL/u);
    expect(source).toMatch(/dictamen n\.º 18/u);
  });
});
