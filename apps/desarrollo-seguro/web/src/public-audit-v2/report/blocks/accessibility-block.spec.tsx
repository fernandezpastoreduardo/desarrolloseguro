import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_PROVISIONAL_COPY } from "../../copy/accessibility-copy.js";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { AccessibilityBlock } from "./accessibility-block.js";
import { ACCESSIBILITY_CASES, type AccessibilityCaseId } from "./accessibility-fixtures.js";
import { selectAccessibility } from "./accessibility-presenter.js";
import { reportWithAccessibility } from "./accessibility-report-fixture.js";

function renderCase(id: AccessibilityCaseId) {
  const model = selectAccessibility(reportWithAccessibility(ACCESSIBILITY_CASES[id]()));
  if (model === null) throw new Error("modelo ausente");
  return render(<AccessibilityBlock model={model} />);
}

describe("bloque de accesibilidad", () => {
  afterEach(cleanup);

  it("región con el título aprobado, eyebrow provisional, método como «Qué significa» y estado", () => {
    renderCase("issues");
    const region = screen.getByRole("region", { name: ACCESSIBILITY_APPROVED_COPY.title });
    expect(region).toHaveAttribute("id", "accessibility");
    expect(within(region).getByText(ACCESSIBILITY_PROVISIONAL_COPY.eyebrow)).toBeInTheDocument();
    expect(within(region).getByText(ACCESSIBILITY_APPROVED_COPY.method)).toBeInTheDocument();
    expect(region.querySelector(".ds-report-block__badges")).toHaveTextContent("Medido");
  });

  it("los seis textos jurídicos van siempre visibles, fuera de cualquier plegable (Q3)", () => {
    const { container } = renderCase("issues");
    const literals = [...container.querySelectorAll("[data-literal]")];
    expect(literals.map((node) => node.textContent)).toEqual([
      ACCESSIBILITY_APPROVED_COPY.pageScope, ACCESSIBILITY_APPROVED_COPY.legalScope, ACCESSIBILITY_APPROVED_COPY.limitations,
      ACCESSIBILITY_APPROVED_COPY.common, ACCESSIBILITY_APPROVED_COPY.revisionRectification, ACCESSIBILITY_PROVISIONAL_COPY.zeroWeight,
    ]);
    literals.forEach((node) => expect(node.closest("details")).toBeNull());
  });

  it("dos perfiles con h3 propios, hechos con h4 y chip neutro sin icono de visto bueno (Q2)", () => {
    const { container } = renderCase("issues");
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Móvil de prueba", "Escritorio de prueba"]);
    expect(container.querySelectorAll("h4")).toHaveLength(7);
    const chips = [...container.querySelectorAll('[data-fact="issue"] .ds-report-chip')];
    expect(chips).toHaveLength(7);
    chips.forEach((chip) => {
      expect(chip).toHaveClass("ds-report-chip--na");
      expect(chip).toHaveTextContent("Hecho medido");
      expect(chip.querySelector("path")?.getAttribute("d")).not.toBe("M3 8.5 6.5 12 13 4.5");
    });
    expect(container.querySelector("[data-fact] .ds-report-chip--ok")).toBeNull();
  });

  it("fichas de recuento (Q6) y referencia técnica en cada incidencia", () => {
    const { container } = renderCase("issues");
    const mobile = container.querySelector('[data-profile="mobile"]') as HTMLElement;
    expect(within(mobile).getAllByRole("listitem").filter((item) => item.classList.contains("ds-metric-tile")).map((item) => item.textContent)).toEqual([
      "7elementos de imagen", "2campos de formulario", "3enlaces", "1botón",
    ]);
    expect(mobile).toHaveTextContent("Referencia técnica: WCAG 1.3.1, 3.3.2 y 4.1.2");
  });

  it("sin incidencias en ambos perfiles: texto global aprobado una vez y sin hechos", () => {
    const { container } = renderCase("clean");
    expect(container.textContent?.split(ACCESSIBILITY_APPROVED_COPY.noIssues).length).toBe(2);
    expect(container.querySelectorAll("[data-fact]")).toHaveLength(0);
  });

  it("«No evaluada» por comprobación y «No medido» por perfil (Q5), sin causa (Q4)", () => {
    const { container } = renderCase("noeval");
    expect(container.querySelector('[data-fact="not-evaluated"]')).toHaveTextContent("Nombre de los campos de formularioNo evaluada");
    expect(container.textContent).not.toMatch(/tiempo|error interno|muro/iu);
    cleanup();
    const failed = renderCase("single").container;
    expect(failed.querySelector('[data-profile="mobile"]')).toHaveTextContent("No medido");
    expect(failed.querySelector(".ds-report-block__badges")).toHaveTextContent("Incompleto");
  });

  it("candidato no confirmado: texto A5 y nada más sobre el perfil", () => {
    const { container } = renderCase("unconfirmed");
    expect(container.querySelector('[data-profile="mobile"] [data-note]')).toHaveTextContent(ACCESSIBILITY_PROVISIONAL_COPY.unconfirmedCandidate);
    expect(container.textContent).not.toContain(ACCESSIBILITY_APPROVED_COPY.noIssues);
  });

  it("detalle técnico cerrado por defecto, en registro técnico, y sin anclas ni anillo de nota (peso cero)", () => {
    const { container } = renderCase("issues");
    const details = container.querySelector("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("measurementVersion: public-audit-accessibility-measurement-v1");
    expect(details.textContent).toContain("referenceVersion: wcag-2.2-a-aa");
    expect(container.querySelector("a[href]")).toBeNull();
    expect(container.querySelector(".ds-score-ring")).toBeNull();
  });

  it("los pictogramas e iconos son decorativos y el dibujo no aporta texto", () => {
    const { container } = renderCase("issues");
    container.querySelectorAll("svg").forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
  });

  it.each(Object.keys(ACCESSIBILITY_CASES).filter((id) => id !== "empty"))("«%s» no usa vocabulario prohibido fuera de los literales aprobados", (id) => {
    const { container } = renderCase(id as AccessibilityCaseId);
    let text = container.textContent ?? "";
    for (const approved of [ACCESSIBILITY_APPROVED_COPY.legalScope, ACCESSIBILITY_APPROVED_COPY.noIssues]) text = text.split(approved).join(" ");
    expect(findVocabularyViolations(text, { expectLegalConsequences: false })).toEqual([]);
    expect(text).not.toMatch(/cumpl|infracci|riesgo|sanci|certificad|100\s?%|€/iu);
  });
});
