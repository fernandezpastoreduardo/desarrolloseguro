import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Consistencia entre la lista congelada de controles de privacidad y cumplimiento legal (spec
 * `public-audit-v2-privacy-legal-controls.md`) y los identificadores de la tabla de dimensiones V3 del código.
 * Lee ambos ficheros como texto: no importa paquetes ni depende de `dist`. Si la lista de la spec diverge de los
 * identificadores del código, la prueba falla.
 */
const SPEC_PATH = new URL(
  "../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-privacy-legal-controls.md",
  import.meta.url,
);
const TABLE_PATH = new URL("../../core/src/public-audit-dimension-table-v3.ts", import.meta.url);

type CodeDimension = "privacy" | "legal" | "candidate" | "outside_initial";

const CODE_ENTRY = /^\s+([a-z0-9_]+):\s*"(privacy|legal|candidate|outside_initial)"/;
const TABLE_START = "export const PUBLIC_AUDIT_DIMENSION_TABLE_V1";
const TABLE_END = "} satisfies";
const RULE_REF = /`([a-z0-9_]+_v1)`/;
const COUNTS_LINE = /^\*\*n_d\*\*: privacidad = (\d+); cumplimiento legal = (\d+)\.$/m;

const SPEC_PRIVACY = "### 2.1 Privacidad";
const SPEC_LEGAL = "### 2.2 Cumplimiento legal";
const SPEC_EXCLUDED = "### 2.3 Fuera de la dimensión";

function codeAssignments(): Map<string, CodeDimension> {
  const lines = readFileSync(TABLE_PATH, "utf8").split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(TABLE_START));
  if (start < 0) throw new Error(`El código no contiene «${TABLE_START}».`);
  const assignments = new Map<string, CodeDimension>();
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith(TABLE_END)) break;
    const match = CODE_ENTRY.exec(line);
    if (match) assignments.set(match[1] as string, match[2] as CodeDimension);
  }
  return assignments;
}

function specLines(): string[] {
  return readFileSync(SPEC_PATH, "utf8").split(/\r?\n/);
}

function sectionRuleRefs(lines: readonly string[], heading: string): string[] {
  const start = lines.indexOf(heading);
  if (start < 0) throw new Error(`La spec no contiene la sección «${heading}».`);
  const rows: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,3} /.test(line)) break;
    if (line.startsWith("|")) rows.push(line);
  }
  // cabecera y separador
  return rows.slice(2).map((row) => {
    const cells = row.split("|").slice(1, -1).map((cell) => cell.trim());
    const match = RULE_REF.exec(cells[1] ?? "");
    if (!match) throw new Error(`Fila sin identificador de regla en «${heading}»: ${row}`);
    return match[1] as string;
  });
}

describe("lista congelada de controles de privacidad y cumplimiento legal frente al código", () => {
  const code = codeAssignments();
  const lines = specLines();
  const privacy = sectionRuleRefs(lines, SPEC_PRIVACY);
  const legal = sectionRuleRefs(lines, SPEC_LEGAL);
  const excluded = sectionRuleRefs(lines, SPEC_EXCLUDED);

  const codeIds = (dimensions: readonly CodeDimension[]): string[] =>
    [...code.entries()].filter(([, dimension]) => dimensions.includes(dimension)).map(([id]) => id).sort();

  it("el código asigna al menos un control a cada dimensión congelada", () => {
    expect(codeIds(["privacy"]).length).toBeGreaterThan(0);
    expect(codeIds(["legal"]).length).toBeGreaterThan(0);
  });

  it("los controles de privacidad de la spec son los de la tabla V3 del código con destino privacy", () => {
    expect([...privacy].sort()).toEqual(codeIds(["privacy"]));
  });

  it("los controles de cumplimiento legal de la spec son los de la tabla V3 del código con destino legal", () => {
    expect([...legal].sort()).toEqual(codeIds(["legal"]));
  });

  it("los excluidos de la spec son los de la tabla V3 del código con destino candidate u outside_initial", () => {
    expect([...excluded].sort()).toEqual(codeIds(["candidate", "outside_initial"]));
  });

  it("cada identificador del código aparece exactamente una vez en la spec (ni falta, ni duplicado)", () => {
    const specAll = [...privacy, ...legal, ...excluded];
    expect(new Set(specAll).size).toBe(specAll.length);
    expect(specAll.sort()).toEqual([...code.keys()].sort());
  });

  it("los recuentos n_d declarados en la spec coinciden con el número de controles de cada lista", () => {
    const match = COUNTS_LINE.exec(lines.join("\n"));
    expect(match, "línea «**n_d**: privacidad = N; cumplimiento legal = M.» en la spec").not.toBeNull();
    expect(Number(match?.[1])).toBe(privacy.length);
    expect(Number(match?.[2])).toBe(legal.length);
  });
});
