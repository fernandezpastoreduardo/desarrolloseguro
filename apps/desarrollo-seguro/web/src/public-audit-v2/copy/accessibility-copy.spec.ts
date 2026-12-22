import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_LAMINA_COPY, ACCESSIBILITY_PROVISIONAL_COPY } from "./accessibility-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; la spec está en la raíz del repositorio.
const SPEC = readFileSync(resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-accessibility.md"), "utf8");
const normalize = (text: string) => text.replace(/\{N\}/gu, "N").replace(/\{M\}/gu, "M");

function approvedTexts(): string[] {
  const { checks, ...rest } = ACCESSIBILITY_APPROVED_COPY;
  return [
    ...Object.values(rest),
    ...Object.values(checks).flatMap((item) => Object.entries(item).filter(([key]) => key !== "reference").map(([, value]) => value as string)),
  ];
}

describe("literales aprobados del bloque de accesibilidad (dictamen n.º 9)", () => {
  it("cada literal aparece sin cambiar una palabra en la spec («Texto publicado»)", () => {
    for (const text of approvedTexts()) expect(SPEC, text).toContain(normalize(text));
  });

  it("cada referencia técnica coincide con la spec", () => {
    for (const item of Object.values(ACCESSIBILITY_APPROVED_COPY.checks)) expect(SPEC).toContain(item.reference);
    expect(Object.keys(ACCESSIBILITY_APPROVED_COPY.checks)).toEqual([...PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1]);
  });

  it("nombra a los dos perfiles de la lámina UI-0", () => {
    expect(ACCESSIBILITY_LAMINA_COPY.profiles).toEqual({ mobile: "Móvil de prueba", desktop: "Escritorio de prueba" });
  });
});

describe("vocabulario prohibido en el copy del bloque", () => {
  // Dictamen n.º 9 y regla del usuario de 2026-12-22. «accesible» solo como término técnico de los literales aprobados.
  const FORBIDDEN = [/cumpl/iu, /incumplimiento/iu, /infracci/iu, /riesgo/iu, /sanci/iu, /certificad/iu, /100\s?%/u, /€/u];
  const TECHNICAL_TERMS = ["nombre accesible", "alternativa textual accesible"];
  const withoutTechnicalTerms = (text: string) => TECHNICAL_TERMS.reduce((acc, term) => acc.split(term).join(""), text);
  const flatten = (value: unknown): string[] =>
    typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.values(value).flatMap(flatten) : [];

  it("los textos provisionales y las etiquetas de lámina no contienen ninguna palabra prohibida", () => {
    for (const text of [...flatten(ACCESSIBILITY_PROVISIONAL_COPY), ...flatten(ACCESSIBILITY_LAMINA_COPY)]) {
      for (const pattern of FORBIDDEN) expect(text, text).not.toMatch(pattern);
      expect(withoutTechnicalTerms(text), text).not.toMatch(/accesible/iu);
    }
  });

  it("el único literal aprobado que contiene «incumplimiento» es el del alcance jurídico, que lo niega", () => {
    const containing = approvedTexts().filter((text) => /incumplimiento/iu.test(text));
    expect(containing).toEqual([ACCESSIBILITY_APPROVED_COPY.legalScope]);
    expect(ACCESSIBILITY_APPROVED_COPY.legalScope).toContain("No constituyen una declaración de incumplimiento legal");
  });
});
