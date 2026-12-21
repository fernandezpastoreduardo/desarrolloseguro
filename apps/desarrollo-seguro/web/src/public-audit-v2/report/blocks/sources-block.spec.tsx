import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../../test-support/published-vocabulary.js";
import { parsePublicAuditReportResponse } from "../public-audit-report-parser.js";
import { publicAuditReportFixture } from "../public-audit-report-test-fixture.js";
import { SourcesBlock } from "./sources-block.js";
import { selectSources } from "./sources-model.js";

describe("bloque de fuentes", () => {
  afterEach(cleanup);

  it("enlaza fuera con noopener noreferrer, avisa del sitio externo y conserva el id de cada fuente", () => {
    const { container } = render(<SourcesBlock model={selectSources(parsePublicAuditReportResponse(publicAuditReportFixture()))} />);
    expect(screen.getByRole("heading", { level: 2, name: "De dónde sale lo que ves" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /enlace externo/u });
    expect(link).toHaveAttribute("href", "https://desarrolloseguro.org/metodologia.html");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/Sitio externo: se abre fuera de DesarrolloSeguro\.org\./u)).toBeInTheDocument();
    expect(container.querySelector("#public-audit-source-auditor-measurement")).not.toBeNull();
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: false })).toEqual([]);
  });

  it("ofrece el historial del dominio sin anclas internas", () => {
    const { container } = render(<SourcesBlock model={selectSources(parsePublicAuditReportResponse(publicAuditReportFixture()))} />);
    expect(screen.getByRole("link", { name: "Ver otros informes de example.org" })).toHaveAttribute("href", "/app/v2/?audit-host=example.org");
    expect(container.querySelector("a[href^='#']")).toBeNull();
  });

  it("sin fuentes muestra el aviso y mantiene el enlace al historial", () => {
    const report = { ...publicAuditReportFixture(), sources: [] };
    const model = selectSources({ ...parsePublicAuditReportResponse(publicAuditReportFixture()), sources: [] } as never);
    render(<SourcesBlock model={model} />);
    expect(report.sources).toEqual([]);
    expect(screen.getByText("No se registraron fuentes externas para este informe.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver otros informes de/u })).toBeInTheDocument();
  });

  it.each(["http://desarrolloseguro.org/metodologia.html", "javascript:alert(1)", "no es una url"])(
    "no enlaza una fuente cuya URL no es https (%s) y la muestra como texto",
    (url) => {
      const report = parsePublicAuditReportResponse(publicAuditReportFixture());
      const [first, ...rest] = report.sources;
      const model = selectSources({ ...report, sources: [{ ...first, url }, ...rest] });
      const { container } = render(<SourcesBlock model={model} />);
      expect(container.querySelectorAll("a[href^='http']")).toHaveLength(rest.length);
      expect(container.querySelector("a[href^='javascript']")).toBeNull();
      expect(screen.getByText(url)).toBeInTheDocument();
    },
  );
});
