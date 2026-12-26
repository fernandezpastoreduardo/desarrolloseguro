import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { getCauseLabel } from "../public-audit-report-copy.js";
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

  it("con la carga agotada, la cronología dice la causa en la captura (dictamen 16, C4); sin el campo, no", () => {
    const literal = "No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.";
    const plain = renderMethod(publicAuditReportV2Fixture("complete"));
    expect(plain.container).not.toHaveTextContent(literal);
    cleanup();
    const { container } = renderMethod({ ...publicAuditReportV2Fixture("complete"), pageLoadCauseCode: "page_load_incomplete" });
    const rows = [...container.querySelectorAll(".ds-method__timeline li")].filter((row) => row.textContent?.includes(literal));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/captura/iu);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("con la carga agotada, la fila de captura no dice «Completada»; el dato y las demás filas no cambian", () => {
    const rowsOf = (report: unknown) => {
      const { container } = renderMethod(report);
      const rows = [...container.querySelectorAll(".ds-method__timeline li")]
        .map((row) => ({ state: row.getAttribute("data-state"), text: row.textContent ?? "" }));
      cleanup();
      return rows;
    };
    const plain = rowsOf(publicAuditReportV2Fixture("complete"));
    const loaded = rowsOf({ ...publicAuditReportV2Fixture("complete"), pageLoadCauseCode: "page_load_incomplete" });
    const capture = plain.findIndex((row) => /captura/iu.test(row.text));
    expect(plain[capture]).toMatchObject({ state: "complete", text: expect.stringContaining("· Completada") });
    expect(loaded[capture]).toMatchObject({ state: "complete", text: expect.stringContaining("· Incompleta · ") });
    expect(loaded[capture]?.text).not.toContain("Completada");
    expect(loaded.filter((_, index) => index !== capture)).toEqual(plain.filter((_, index) => index !== capture));
  });

  it("la causa de consentimiento por carga incompleta usa el mismo literal y no la etiqueta genérica", () => {
    expect(getCauseLabel("consent_page_load_incomplete"))
      .toBe("No se pudo completar la observación de la carga de la página dentro del tiempo previsto para el análisis.");
  });

  it("informe V1: no pinta navegaciones", () => {
    const { container } = renderMethod(publicAuditReportFixture());
    expect(container).not.toHaveTextContent("Navegaciones observadas");
  });
});
