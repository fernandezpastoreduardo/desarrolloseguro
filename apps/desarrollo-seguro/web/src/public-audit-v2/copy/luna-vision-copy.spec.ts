import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LUNA_VISION_PROVISIONAL_TEXTS, lunaVisionMethodLine } from "./luna-vision-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; las guías están en la raíz del repositorio.
const read = (name: string): string =>
  readFileSync(resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro", name), "utf8");

/** Filas de la sección «Luna, visión (LV6)» de la lista del abogado: Id y texto. */
function lawyerListRows(): Map<string, string> {
  const list = read("textos-a-comprobar-por-el-abogado.md");
  const start = list.indexOf("## Luna, visión (LV6)");
  if (start === -1) throw new Error("lawyer_list_section_missing");
  const next = list.indexOf("\n## ", start + 1);
  const rows = new Map<string, string>();
  for (const line of list.slice(start, next === -1 ? undefined : next).split("\n")) {
    const cells = line.split("|").map((cell) => cell.trim());
    if (/^LV6-\d+$/u.test(cells[1] ?? "")) rows.set(cells[1]!, cells[3] ?? "");
  }
  return rows;
}

describe("textos del reconocimiento visual de Luna", () => {
  it("la línea de método sigue la plantilla literal de la spec", () => {
    expect(read("public-audit-v2-luna-vision.md")).toContain("«reconocimiento visual asistido por IA, criterios vN»");
    expect(lunaVisionMethodLine("vN")).toBe("reconocimiento visual asistido por IA, criterios vN");
  });

  it("cada texto provisional del código está en la lista del abogado, literal, y al revés", () => {
    const rows = lawyerListRows();
    expect([...rows.keys()].sort()).toEqual(Object.keys(LUNA_VISION_PROVISIONAL_TEXTS).sort());
    for (const [id, text] of Object.entries(LUNA_VISION_PROVISIONAL_TEXTS)) expect(rows.get(id)).toBe(text);
  });
});
