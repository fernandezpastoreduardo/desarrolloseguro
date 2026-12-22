import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_PROVISIONAL_COPY } from "../../copy/accessibility-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; la lista y el código se leen en disco (sin duplicar el texto a mano).
const ROOT = resolve(process.cwd(), "../../../");
const LIST = readFileSync(resolve(ROOT, "agentic-guidelines/desarrollo-seguro/textos-a-comprobar-por-el-abogado.md"), "utf8");
const COPY_SOURCE = readFileSync(resolve(process.cwd(), "src/public-audit-v2/copy/accessibility-copy.ts"), "utf8");

type Row = { id: string; location: string; text: string };

function sectionRows(): Row[] {
  const section = LIST.split(/^## /mu).find((part) => part.startsWith("Bloque «Accesibilidad» (F2)"));
  if (section === undefined) throw new Error("sección F2 ausente en la lista del abogado");
  return section
    .split("\n")
    .filter((line) => /^\| A\d/u.test(line))
    .map((line) => {
      const cells = line.split("|").map((cell) => cell.trim());
      return { id: cells[1], location: cells[2], text: cells[3] };
    });
}

function resolvePath(path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => (value as Record<string, unknown>)[key], ACCESSIBILITY_PROVISIONAL_COPY);
}

describe("lista de textos a comprobar por el abogado (sección F2)", () => {
  const rows = sectionRows();
  const coded = rows.filter((row) => row.location.includes("ACCESSIBILITY_PROVISIONAL_COPY."));

  it("recoge los ids A1 a A11 de la Consulta 13 A (A7 desglosado)", () => {
    expect(rows.map((row) => row.id.replace(/[a-z]$/u, "")).filter((id, index, all) => all.indexOf(id) === index)).toEqual(
      ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10", "A11"],
    );
  });

  it.each(coded.map((row) => [row.id, row] as const))("%s: el texto de la tabla coincide con el código", (_id, row) => {
    const path = /ACCESSIBILITY_PROVISIONAL_COPY\.([\w.]+)/u.exec(row.location)?.[1] ?? "";
    const value = resolvePath(path);
    const text = typeof value === "string" ? value : Object.values(value as Record<string, string>).join(" · ");
    expect(row.text).toBe(text);
    expect(COPY_SOURCE).toContain(`// PROVISIONAL: ver textos-a-comprobar-por-el-abogado.md (${row.id})`);
  });

  it("todo texto provisional del código figura en la lista", () => {
    const listed = new Set(coded.map((row) => /ACCESSIBILITY_PROVISIONAL_COPY\.(\w+)/u.exec(row.location)?.[1]));
    expect([...listed].sort()).toEqual(Object.keys(ACCESSIBILITY_PROVISIONAL_COPY).sort());
  });

  it("las decisiones sin código (A6, A10, A11) no publican texto", () => {
    expect(rows.filter((row) => !row.location.includes("ACCESSIBILITY_PROVISIONAL_COPY.")).map((row) => row.id)).toEqual(["A6", "A10", "A11"]);
  });
});
