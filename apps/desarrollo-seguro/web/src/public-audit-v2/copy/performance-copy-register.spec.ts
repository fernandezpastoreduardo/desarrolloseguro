import { describe, expect, it } from "vitest";
import { PERFORMANCE_PROVISIONAL_COPY, PERFORMANCE_PROVISIONAL_IDS } from "./performance-copy.js";

// Este paquete no declara tipos de Node: se tipa a mano lo mínimo de node:fs. Vitest se ejecuta desde apps/desarrollo-seguro/web.
interface NodeFs {
  readFileSync(path: string, encoding: "utf8"): string;
}
const nodeFs = "node:fs";
const fs = (await import(/* @vite-ignore */ nodeFs)) as NodeFs;
const LIST = fs.readFileSync("../../../agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md", "utf8");
const HEADING = "## Bloque «Cuánto tarda en cargar» (F1/F1b)";

function sectionRows(): Map<string, string> {
  const start = LIST.indexOf(HEADING);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = LIST.slice(start + HEADING.length);
  const next = rest.search(/^## /mu);
  const body = next === -1 ? rest : rest.slice(0, next);
  const rows = new Map<string, string>();
  for (const line of body.split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    const id = cells[1];
    if (id !== undefined && /^B\d+$/u.test(id)) rows.set(id, /«(.*)»/u.exec(cells[3] ?? "")?.[1] ?? "");
  }
  return rows;
}

describe("lista de textos a comprobar por el abogado: bloque de rendimiento", () => {
  const rows = sectionRows();

  it("la sección lista exactamente los Id del código (B1-B11)", () => {
    expect([...rows.keys()].sort()).toEqual(Object.keys(PERFORMANCE_PROVISIONAL_IDS).sort());
    expect(Object.keys(PERFORMANCE_PROVISIONAL_COPY).sort()).toEqual(Object.values(PERFORMANCE_PROVISIONAL_IDS).sort());
  });

  for (const [id, key] of Object.entries(PERFORMANCE_PROVISIONAL_IDS)) {
    it(`${id}: el texto de la lista coincide literalmente con ${key}`, () => {
      expect(rows.get(id)).toBe(PERFORMANCE_PROVISIONAL_COPY[key]);
    });
  }
});
