import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; la lista y el código se leen en disco (sin duplicar el texto a mano).
const ROOT = resolve(process.cwd(), "../../../");
const LIST = readFileSync(resolve(ROOT, "agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md"), "utf8");
const COPY_SOURCE = readFileSync(resolve(process.cwd(), "src/public-audit-v2/copy/accessibility-copy.ts"), "utf8");

const SECTION_TITLE = "Bloque «Accesibilidad» (F2)";

function section(): string {
  const found = LIST.split(/^## /mu).find((part) => part.startsWith(SECTION_TITLE));
  if (found === undefined) throw new Error("sección F2 ausente en la lista del abogado");
  return found;
}

/** Filas de la tabla de la sección (`| Id | Ubicación | Texto | Motivo |`), sin la cabecera. */
function rows(): string[][] {
  return section()
    .split("\n")
    .filter((line) => /^\| [A-Z]\d/u.test(line))
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
}

describe("lista de textos a comprobar por el abogado (sección F2)", () => {
  it("el dictamen n.º 18 aprobó todo: la sección no deja textos pendientes", () => {
    expect(section().trim().split("\n").slice(1).filter((line) => line.trim() !== "")).toEqual(["Sin textos pendientes: aprobados por el dictamen n.º 18."]);
    expect(rows()).toEqual([]);
  });

  it("el código ya no lleva textos provisionales ni su marca", () => {
    expect(COPY_SOURCE).not.toMatch(/PROVISIONAL/u);
  });

  it("mantiene la cabecera común del fichero", () => {
    expect(LIST).toMatch(/^# Textos a comprobar por el abogado\n\nLista única de textos provisionales/u);
  });

  it("cada fila que la sección pudiera recuperar apunta a una constante existente del copy", () => {
    for (const [id, location] of rows()) {
      const constant = /`copy\/accessibility-copy\.ts` · `(\w+)/u.exec(location)?.[1];
      expect(COPY_SOURCE, id).toContain(`export const ${constant}`);
    }
  });
});
