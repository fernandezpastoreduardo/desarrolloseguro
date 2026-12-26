import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findVocabularyViolations } from "../test-support/published-vocabulary.js";
import { PublicAuditReportView } from "./public-audit-report.js";
import { selectVerdict } from "./blocks/verdict-presenter.js";
import { parsePublicAuditReportResponse } from "./public-audit-report-parser.js";

// Informes reales anonimizados (e2e/fixtures/real-reports): son los que verifica el rediseño.
const DIR = join(dirname(new URL(import.meta.url).pathname), "../../../e2e/fixtures/real-reports");
const load = (name: string) => parsePublicAuditReportResponse(JSON.parse(readFileSync(join(DIR, `${name}.json`), "utf8")));

describe("informes reales en el rediseño", () => {
  afterEach(cleanup);

  it("pagar o aceptar: dice arriba qué parte falta y no la repite debajo", () => {
    const model = selectVerdict(load("paid-alternative"));
    expect(model.missingHeadline).toEqual(["Falta la parte de Privacidad: no pudimos comprobar qué ocurre después de rechazar."]);
    render(<PublicAuditReportView report={load("paid-alternative")} />);
    expect(screen.getAllByText(model.missingHeadline[0]!)).toHaveLength(1);
    // El detalle de las comprobaciones que faltaron sigue en «Notas por partes».
    expect(screen.getByText(model.missingReasons[0]!)).toBeInTheDocument();
  });

  it.each(["paid-alternative", "legal-findings"])("«%s» no usa vocabulario vetado", (name) => {
    const { container } = render(<PublicAuditReportView report={load(name)} />);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: name === "legal-findings" })).toEqual([]);
  });
});
