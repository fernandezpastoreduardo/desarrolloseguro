import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportFixture, publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { MethodBlock } from "./method-block.js";
import { selectMethod } from "./method-model.js";

const renderMethod = (report: unknown) => render(<MethodBlock model={selectMethod(parsePublicAuditReportResponse(report))} />);

describe("bloque «Cómo se hizo»", () => {
  afterEach(cleanup);

  it("el recorrido técnico va dentro de un plegable cerrado con la frase llana fuera", () => {
    const { container } = renderMethod(publicAuditReportFixture());
    expect(screen.getByRole("heading", { level: 2, name: "Cómo se hizo" })).toBeInTheDocument();
    expect(screen.getByText(/Aquí está el recorrido técnico completo/u)).toBeInTheDocument();
    const details = container.querySelector("details");
    expect(details).not.toHaveAttribute("open");
    expect(details?.querySelector("summary")).toHaveTextContent("Detalle técnico: cronología y redirecciones");
    expect(details).toContainElement(screen.getByRole("list", { name: "Cronología de la auditoría", hidden: true }));
    expect(details).toHaveTextContent("Redirección observada: example.org → www.example.org (HTTP 301)");
    expect(details).toHaveTextContent(/rúbrica · /u);
    expect(details).toHaveTextContent(/reglas deterministas · /u);
    expect(container.querySelector("a[href^='#']")).toBeNull();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("informe V2: navegaciones y versiones propias dentro del plegable", () => {
    const { container } = renderMethod(publicAuditReportV2Fixture("complete"));
    const details = container.querySelector("details")!;
    expect(details).toHaveTextContent("Navegaciones observadas");
    expect(details).toHaveTextContent(/Documento solicitado: example\.org \(HTTPS\)/u);
    expect(details).toHaveTextContent(/rama de rechazo · Antes de elegir · carga inicial/u);
    expect(details).toHaveTextContent(/navegaciones · /u);
    expect(details).toHaveTextContent("Las rutas y parámetros de las páginas no se incluyen en el informe público.");
  });

  it("informe V1: no pinta navegaciones", () => {
    const { container } = renderMethod(publicAuditReportFixture());
    expect(container).not.toHaveTextContent("Navegaciones observadas");
  });
});
