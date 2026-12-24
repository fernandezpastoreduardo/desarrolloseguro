import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1 } from "./public-audit-v2-score-v3-weights.js";

/*
 * Consistencia entre la spec de puntuación y las constantes de pesos del código.
 * Solo compara la sección «Vigente en código (verificado por test)». La sección «Aprobados, pendientes de implementar»
 * de la misma spec no se comprueba aquí: describe la rúbrica futura y, hasta que se implemente, no debe coincidir con el código.
 */
const SPEC_PATH = new URL(
  "../../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-scoring-dimensions.md",
  import.meta.url,
);
const SECTION_HEADING = "### Vigente en código (verificado por test)";
const THRESHOLD_LINE = /^Umbral de rendimiento bajo \(estricto\): (\d+)\.$/m;
const LABEL_TO_KEY: Readonly<Record<string, "privacy" | "legal" | "performance">> = {
  Privacidad: "privacy",
  "Cumplimiento legal": "legal",
  Rendimiento: "performance",
};

type SpecRow = { readonly key: "privacy" | "legal" | "performance"; readonly base: number; readonly low: number };

function readVigenteSection(): string {
  const lines = readFileSync(SPEC_PATH, "utf8").split(/\r?\n/);
  const start = lines.indexOf(SECTION_HEADING);
  if (start < 0) {
    throw new Error(`La spec de puntuación no contiene la sección «${SECTION_HEADING}».`);
  }
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,3} /.test(line)) break;
    body.push(line);
  }
  return body.join("\n");
}

function parseSpecRows(section: string): SpecRow[] {
  const rows = section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2) // cabecera y separador
    .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  return rows.map(([label, base, low]) => {
    const key = LABEL_TO_KEY[label ?? ""];
    if (!key) throw new Error(`Dimensión desconocida en la tabla vigente: «${label ?? ""}».`);
    return { key, base: Number(base), low: Number(low) };
  });
}

describe("pesos vigentes de la spec frente a las constantes del código", () => {
  const section = readVigenteSection();
  const rows = parseSpecRows(section);

  it("la tabla vigente declara exactamente las tres dimensiones de la versión actual", () => {
    expect(rows.map((row) => row.key).sort()).toEqual(["legal", "performance", "privacy"]);
  });

  it("los pesos base de la tabla vigente coinciden con los pesos normales del código", () => {
    for (const row of rows) {
      expect(row.base, `pesos base de ${row.key}`).toBe(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.normal[row.key]);
    }
  });

  it("los pesos con rendimiento bajo de la tabla vigente coinciden con el código", () => {
    for (const row of rows) {
      expect(row.low, `pesos con rendimiento bajo de ${row.key}`).toBe(
        PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.lowPerformance.weights[row.key],
      );
    }
  });

  it("el umbral de rendimiento bajo de la spec coincide con el del código", () => {
    const match = THRESHOLD_LINE.exec(section);
    expect(match, "línea «Umbral de rendimiento bajo (estricto): N.» en la sección vigente").not.toBeNull();
    expect(Number(match?.[1])).toBe(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.lowPerformance.threshold);
  });

  it("las dos tablas de pesos del código suman 100", () => {
    const normal = Object.values(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.normal).reduce((sum, weight) => sum + weight, 0);
    const low = Object.values(PUBLIC_AUDIT_SCORE_V3_WEIGHTS_V1.lowPerformance.weights).reduce(
      (sum, weight) => sum + weight,
      0,
    );
    expect(normal).toBe(100);
    expect(low).toBe(100);
  });
});
