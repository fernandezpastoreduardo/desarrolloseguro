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
    // V4: con la alternativa de pago y nada que restar, la frase dice «Sin nota» y que el rechazo no se pudo probar.
    expect(model.missingHeadline).toEqual(["Privacidad: Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo."]);
    render(<PublicAuditReportView report={load("paid-alternative")} />);
    expect(screen.getAllByText(model.missingHeadline[0]!)).toHaveLength(1);
    // La frase ya dicha arriba no se repite en «Notas por partes».
    expect(model.missingReasons).not.toContain(model.missingHeadline[0]);
  });

  it.each(["paid-alternative", "legal-findings"])("«%s» no usa vocabulario vetado", (name) => {
    const { container } = render(<PublicAuditReportView report={load(name)} />);
    expect(findVocabularyViolations(container.textContent ?? "", { expectLegalConsequences: name === "legal-findings" })).toEqual([]);
  });

  it("los hallazgos jurídicos van antes del resto del resumen, fuera de plegables y una sola vez", () => {
    const { container } = render(<PublicAuditReportView report={load("legal-findings")} />);
    const lead = container.querySelector(".ds-verdict__lead")!;
    expect(container.querySelector(".ds-verdict__card")!.nextElementSibling).toBe(lead);
    expect(lead.querySelectorAll("ul.ds-fact-list > li")).toHaveLength(2);
    expect(lead.querySelector("details article")).toBeNull();
    expect(lead.querySelector("#legal-procedure")).not.toBeNull();
    expect(container.querySelectorAll("#legal-findings")).toHaveLength(1);
    expect(container.querySelector(".ds-key-points")?.textContent ?? "").not.toContain("seguimiento");
    // Los dos literales del dictamen 43 §12 conservan su «Qué hacer».
    expect(lead.textContent).toContain("Configurar el aviso para que esas tecnologías no se carguen antes de una elección válida.");
    expect(lead.textContent).toContain("Revisar que el rechazo bloquee esas tecnologías y que no se carguen antes de la elección.");
  });

  it("sin hallazgos jurídicos no hay hueco arriba", () => {
    const { container } = render(<PublicAuditReportView report={load("paid-alternative")} />);
    expect(container.querySelector(".ds-verdict__lead")).toBeNull();
  });
});
