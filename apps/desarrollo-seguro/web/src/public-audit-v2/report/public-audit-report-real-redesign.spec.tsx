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

// Variante sintética de «legal-findings» con el hallazgo de identificador tras rechazar (rúbrica y nota recalculadas).
const loadIdentifierAfterReject = (attempted: boolean) => {
  const raw = JSON.parse(readFileSync(join(DIR, "../identifier-after-reject.json"), "utf8")) as { evidence: Record<string, unknown>[] };
  for (const row of raw.evidence) if (row.type === "identifier_transmission" && attempted) row.attempted = true;
  return parsePublicAuditReportResponse(raw);
};

describe("informes reales en el rediseño", () => {
  afterEach(cleanup);

  it("pagar o aceptar: dice arriba qué parte falta y no la repite debajo", () => {
    const model = selectVerdict(load("paid-alternative"));
    expect(model.missingHeadline).toEqual(["Falta la parte de Privacidad: no pudimos comprobar qué ocurre después de rechazar."]);
    render(<PublicAuditReportView report={load("paid-alternative")} />);
    expect(screen.getAllByText(model.missingHeadline[0]!)).toHaveLength(1);
    // V4: la fila de Privacidad explica que no hay nota, sin sustituir la frase de arriba.
    const row = screen.getByText("Privacidad: Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo.").closest("li");
    expect(row).toHaveTextContent("Privacidad");
    expect(screen.getAllByText("Privacidad: Sin nota. En el primer paso, el aviso mostraba una alternativa de pago para rechazar. No se realizó ningún pago y no se pudo probar el rechazo.")).toHaveLength(1);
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

describe("identificador tras rechazar en su tarjeta jurídica", () => {
  afterEach(cleanup);

  it.each([
    [false, "se acreditó la transmisión a un proveedor de seguimiento de un identificador ya guardado en el navegador."],
    [true, "la página intentó transmitir a un proveedor de seguimiento un identificador ya guardado en el navegador."],
  ])("pinta qué pasa, sin consejo al titular (R12; envío bloqueado: %s)", (attempted, happens) => {
    render(<PublicAuditReportView report={loadIdentifierAfterReject(attempted)} />);
    const card = screen.getByText(new RegExp(happens.replaceAll(".", "\\."), "u")).closest("article, li, section")!;
    expect(card).not.toHaveTextContent("Revisar que el rechazo detenga esos envíos.");
  });
});
