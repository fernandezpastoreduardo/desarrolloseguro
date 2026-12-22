import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1 } from "@desarrolloseguro/core/public-audit-accessibility-measurement-v1";
import { describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_D18_APPROVED_COPY, ACCESSIBILITY_LAMINA_COPY, ACCESSIBILITY_TECHNICAL_COPY } from "./accessibility-copy.js";

// Vitest se ejecuta desde apps/desarrollo-seguro/web; la spec está en la raíz del repositorio.
const SPEC = readFileSync(resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro/public-audit-v2-accessibility.md"), "utf8");
const DICTAMEN_18 = readFileSync(
  resolve(process.cwd(), "../../../agentic-guidelines/desarrollo-seguro/legal-dictamen-18-textos-accesibilidad-rendimiento.md"),
  "utf8",
);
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

describe("literales del dictamen n.º 18 (Consulta 13 A)", () => {
  const D18 = ACCESSIBILITY_D18_APPROVED_COPY;

  it("los textos aprobados aparecen sin retocar en el dictamen (A1, A2, A4, A5, A8, A10, A11)", () => {
    const literals = [
      D18.eyebrow, ...Object.values(D18.checkNames), D18.profileWithoutIncidents, D18.pendingCheck, D18.pendingCountSingular,
      D18.zeroWeight, D18.observedOn, D18.languageScope, D18.consolidated, D18.methodFoldTitle, D18.reviewLink,
    ];
    for (const text of literals) expect(DICTAMEN_18, text).toContain(text);
    expect(DICTAMEN_18).toContain(D18.pendingCountPlural.replace("{N}", "N"));
  });

  it("los criterios WCAG de A2 coinciden con los del dictamen", () => {
    expect(D18.checkCriteria).toEqual({
      language_not_declared: "WCAG 3.1.1", page_title_missing: "WCAG 2.4.2", image_text_alternative_missing: "WCAG 1.1.1",
      form_field_name_missing: "WCAG 4.1.2", link_or_button_name_missing: "WCAG 4.1.2", viewport_zoom_restricted: "WCAG 1.4.4",
    });
    expect(Object.keys(D18.checkNames)).toEqual([...PUBLIC_AUDIT_ACCESSIBILITY_CHECK_CODES_V1]);
  });

  it("A7: los singulares concuerdan con los literales del dictamen n.º 9 salvo número, género y verbo, sin «(s)»", () => {
    const { checks } = ACCESSIBILITY_APPROVED_COPY;
    expect(D18.singular.formFields).toBe(
      checks.form_field_name_missing.text.replace("Se han detectado {N} campos de formulario para los que no se ha", "Se ha detectado 1 campo de formulario para el que no se ha"),
    );
    expect(D18.singular.imagesTextAlternative).toBe(
      checks.image_text_alternative_missing.text.replace("Se han detectado {N} elementos de imagen para los que", "Se ha detectado 1 elemento de imagen para el que"),
    );
    expect(D18.singular.imagesAltOnly).toBe(checks.image_text_alternative_missing.textAltOnly.replace("Se han detectado {N} imágenes", "Se ha detectado 1 imagen"));
    for (const text of Object.values(D18.singular)) expect(text).not.toMatch(/\(s\)/u);
  });
});

describe("vocabulario prohibido en el copy del bloque", () => {
  // Dictamen n.º 9 y regla del usuario de 2026-12-22. «accesible» solo como término técnico de los literales aprobados.
  const FORBIDDEN = [/cumpl/iu, /incumplimiento/iu, /infracci/iu, /riesgo/iu, /sanci/iu, /certificad/iu, /100\s?%/u, /€/u];
  const TECHNICAL_TERMS = ["nombre accesible", "alternativa textual accesible", "Nombre accesible", "Nombre accesible completo"];
  const withoutTechnicalTerms = (text: string) => TECHNICAL_TERMS.reduce((acc, term) => acc.split(term).join(""), text);
  const flatten = (value: unknown): string[] =>
    typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.values(value).flatMap(flatten) : [];

  it("los textos del dictamen n.º 18, el detalle técnico y las etiquetas de lámina no contienen ninguna palabra prohibida", () => {
    // El texto consolidado niega la certificación («No constituye una certificación…»): es literal del dictamen n.º 18.
    const { consolidated, ...rest } = ACCESSIBILITY_D18_APPROVED_COPY;
    expect(consolidated).toContain("No constituye una certificación de accesibilidad");
    for (const text of [...flatten(rest), ...flatten(ACCESSIBILITY_TECHNICAL_COPY), ...flatten(ACCESSIBILITY_LAMINA_COPY)]) {
      for (const pattern of FORBIDDEN) expect(text, text).not.toMatch(pattern);
      expect(withoutTechnicalTerms(text), text).not.toMatch(/accesible/iu);
    }
  });

  it("el copy del bloque no contiene nombres del contrato (dictamen n.º 18)", () => {
    for (const text of [...flatten(ACCESSIBILITY_D18_APPROVED_COPY), ...flatten(ACCESSIBILITY_TECHNICAL_COPY), ...flatten(ACCESSIBILITY_LAMINA_COPY)]) {
      expect(text, text).not.toMatch(/transferBytes|\bscore\b|\bnull\b|noIssuesPublished|measurementVersion|referenceVersion|observedAt|_issue|not_evaluated/u);
    }
  });

  it("el único literal aprobado que contiene «incumplimiento» es el del alcance jurídico, que lo niega", () => {
    const containing = approvedTexts().filter((text) => /incumplimiento/iu.test(text));
    expect(containing).toEqual([ACCESSIBILITY_APPROVED_COPY.legalScope]);
    expect(ACCESSIBILITY_APPROVED_COPY.legalScope).toContain("No constituyen una declaración de incumplimiento legal");
  });
});
