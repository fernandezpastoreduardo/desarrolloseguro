import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ACCESSIBILITY_APPROVED_COPY, ACCESSIBILITY_D18_APPROVED_COPY } from "../../copy/accessibility-copy.js";
import { LEGAL_RECTIFICATION_HREF_V1 } from "../public-audit-report-legal-common-block.js";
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

  it("región con el título aprobado, eyebrow A1, método como «Qué significa» y estado", () => {
    renderCase("issues");
    const region = screen.getByRole("region", { name: ACCESSIBILITY_APPROVED_COPY.title });
    expect(region).toHaveAttribute("id", "accessibility");
    expect(within(region).getByText(ACCESSIBILITY_D18_APPROVED_COPY.eyebrow)).toBeInTheDocument();
    expect(within(region).getByText(ACCESSIBILITY_APPROVED_COPY.method)).toBeInTheDocument();
    expect(region.querySelector(".ds-report-block__badges")).toHaveTextContent("Medido");
  });

  it("lo esencial va siempre visible, fuera de cualquier plegable (A11), con A8 justo tras el texto consolidado", () => {
    const { container } = renderCase("issues");
    const literals = [...container.querySelectorAll("[data-literal]")];
    expect(literals.map((node) => node.textContent)).toEqual([
      ACCESSIBILITY_D18_APPROVED_COPY.consolidated, ACCESSIBILITY_D18_APPROVED_COPY.zeroWeight,
      ACCESSIBILITY_APPROVED_COPY.legalScope, ACCESSIBILITY_APPROVED_COPY.pageScope, ACCESSIBILITY_APPROVED_COPY.common,
      ACCESSIBILITY_APPROVED_COPY.limitations, ACCESSIBILITY_D18_APPROVED_COPY.languageScope, ACCESSIBILITY_APPROVED_COPY.revisionRectification,
    ]);
    literals.forEach((node) => expect(node.closest("details")).toBeNull());
    expect(screen.getByText(ACCESSIBILITY_APPROVED_COPY.method).closest("details")).toBeNull();
  });

  it("el contexto común aparece una sola vez, no por perfil (A6)", () => {
    const { container } = renderCase("issues");
    for (const text of [ACCESSIBILITY_D18_APPROVED_COPY.consolidated, ACCESSIBILITY_APPROVED_COPY.legalScope, ACCESSIBILITY_APPROVED_COPY.pageScope]) {
      expect(container.textContent?.split(text).length, text).toBe(2);
    }
    container.querySelectorAll("[data-profile]").forEach((profile) => expect(profile.querySelector("[data-literal]")).toBeNull());
  });

  it("enlace «Solicitar revisión o rectificación» siempre visible, con el destino del procedimiento del informe", () => {
    const { container } = renderCase("issues");
    const link = screen.getByRole("link", { name: ACCESSIBILITY_D18_APPROVED_COPY.reviewLink });
    expect(link).toHaveAttribute("href", LEGAL_RECTIFICATION_HREF_V1);
    expect(link.closest("details")).toBeNull();
    expect(container.querySelectorAll("a[href]")).toHaveLength(1);
  });

  it("plegable cerrado con el título «Metodología y alcance de las comprobaciones» y las seis comprobaciones dentro", () => {
    const { container } = renderCase("issues");
    const fold = [...container.querySelectorAll("details")].find((node) => node.textContent?.startsWith(ACCESSIBILITY_D18_APPROVED_COPY.methodFoldTitle));
    expect(fold).toBeDefined();
    expect((fold as HTMLDetailsElement).open).toBe(false);
    expect(fold?.querySelector("summary")).toHaveTextContent("Metodología y alcance de las comprobaciones");
    expect([...(fold?.querySelectorAll("[data-method-check]") ?? [])].map((item) => item.textContent)).toEqual([
      "Declaración del idioma del documento WCAG 3.1.1", "Presencia del título de la página WCAG 2.4.2",
      "Alternativas textuales de las imágenes WCAG 1.1.1", "Nombre accesible de los campos de formulario WCAG 4.1.2",
      "Nombre accesible de enlaces y botones WCAG 4.1.2", "Configuración del zoom de la página WCAG 1.4.4",
    ]);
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
    expect(container.querySelector('[data-fact="not-evaluated"]')).toHaveTextContent("Nombre accesible de los campos de formularioNo evaluada");
    expect(container.textContent).not.toMatch(/tiempo|error interno|muro/iu);
    cleanup();
    const failed = renderCase("single").container;
    expect(failed.querySelector('[data-profile="mobile"]')).toHaveTextContent("No medido");
    expect(failed.querySelector(".ds-report-block__badges")).toHaveTextContent("Incompleto");
  });

  it("nada sobre pendientes: ni A5 ni recuento, y el perfil sin hechos lleva solo A4", () => {
    const { container } = renderCase("unconfirmed");
    expect(container.textContent).not.toMatch(/pendiente/iu);
    expect(container.querySelector('[data-profile="mobile"] [data-note]')).toHaveTextContent(ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents);
    expect(container.textContent).not.toContain(ACCESSIBILITY_APPROVED_COPY.noIssues);
  });

  it("A4 solo con al menos una comprobación evaluada y sin filas favorables ni marcas de verificación (A3)", () => {
    const { container } = renderCase("allnoeval");
    expect(container.querySelector('[data-profile="mobile"] [data-note]')).toBeNull();
    expect(container.querySelector('[data-profile="desktop"] [data-note]')).toHaveTextContent(ACCESSIBILITY_D18_APPROVED_COPY.profileWithoutIncidents);
    expect(container.textContent).not.toContain("demás comprobaciones");
    expect(container.querySelector("[data-fact] .ds-report-chip--ok")).toBeNull();
  });

  it("concordancia 1/N en el bloque, incluidas las etiquetas de las fichas (A7)", () => {
    const { container } = renderCase("singular");
    expect(container.textContent).toContain("Se ha detectado 1 elemento de imagen para el que");
    expect(container.textContent).toContain("Se han detectado 1 enlace y 1 botón");
    expect(container.textContent).not.toMatch(/\(s\)/u);
    const tiles = [...container.querySelectorAll('[data-profile="mobile"] .ds-metric-tile')].map((tile) => tile.textContent);
    expect(tiles).toEqual(["1elemento de imagen", "1campo de formulario", "1enlace", "1botón"]);
    cleanup();
    expect(renderCase("issues").container.textContent).toContain("Se han detectado 2 campos de formulario");
  });

  it("la fecha «Observado el» solo figura en los perfiles medidos, con zona horaria (A9)", () => {
    const { container } = renderCase("single");
    expect(container.querySelector('[data-profile="mobile"]')?.textContent).not.toContain(ACCESSIBILITY_D18_APPROVED_COPY.observedOn);
    expect(container.querySelector('[data-profile="mobile"] time')).toBeNull();
    expect(container.querySelector('[data-profile="desktop"] .ds-accessibility__when')).toHaveTextContent("Observado el 2026-12-22 10:44 UTC");
    expect(container.textContent).not.toContain("2026-12-22 10:44 UTC Observado");
    expect(container.querySelectorAll("time")).toHaveLength(1);
  });

  it("con un solo perfil medido, el perfil no medido queda identificado por su nombre y «No medido»", () => {
    const { container } = renderCase("single");
    expect(container.querySelector('[data-profile="mobile"] h3')).toHaveTextContent("Móvil de prueba");
    expect(container.querySelector('[data-profile="mobile"]')).toHaveTextContent("No medido");
    expect(container.querySelector('[data-profile="desktop"]')).toHaveTextContent("Medido");
  });

  it("detalle técnico cerrado por defecto, en registro técnico, y sin anclas ni anillo de nota (peso cero)", () => {
    const { container } = renderCase("issues");
    const details = [...container.querySelectorAll("details")].find((node) => node.querySelector("summary")?.textContent === "Detalle técnico: comprobaciones y versiones") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("Versión de la medición: public-audit-accessibility-measurement-v1");
    expect(details.textContent).toContain("Versión de la referencia WCAG: wcag-2.2-a-aa");
    expect(details.textContent).not.toMatch(/\bnull\b|transferBytes|noIssuesPublished|measurementVersion/u);
    expect([...container.querySelectorAll("a[href]")].filter((anchor) => anchor.getAttribute("href")?.startsWith("#"))).toEqual([]);
    expect(container.querySelector(".ds-score-ring")).toBeNull();
  });

  it("los pictogramas e iconos son decorativos y el dibujo no aporta texto", () => {
    const { container } = renderCase("issues");
    container.querySelectorAll("svg").forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
  });

  it.each(Object.keys(ACCESSIBILITY_CASES).filter((id) => id !== "empty"))("«%s» no usa vocabulario prohibido fuera de los literales aprobados", (id) => {
    const { container } = renderCase(id as AccessibilityCaseId);
    let text = container.textContent ?? "";
    for (const approved of [ACCESSIBILITY_APPROVED_COPY.legalScope, ACCESSIBILITY_APPROVED_COPY.noIssues, ACCESSIBILITY_D18_APPROVED_COPY.consolidated]) text = text.split(approved).join(" ");
    expect(findVocabularyViolations(text, { expectLegalConsequences: false })).toEqual([]);
    expect(text).not.toMatch(/cumpl|infracci|riesgo|sanci|certificad|100\s?%|€/iu);
  });
});
