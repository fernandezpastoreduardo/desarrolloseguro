import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { InternalAuditSummary } from "./internal-audit-summary.js";

// Spec: agentic-guidelines/desarrollo-seguro/public-audit-v2-private-review.md («V1»).
describe("InternalAuditSummary", () => {
  afterEach(cleanup);

  it("muestra solo fecha, resultado global y la atribución, sin criterios ni diagnóstico", () => {
    render(<InternalAuditSummary result={{ policyVersion: "private-review-public-v2", reviewedOn: "2026-09-01", outcome: "con_aspectos_a_mejorar" }} />);

    const section = screen.getByRole("region", { name: "Revisión interna de Grumphya" });
    expect(section.textContent).toBe(
      "Revisión interna de Grumphya" +
      "Fecha de la revisión1 de septiembre de 2026" +
      "ResultadoHay aspectos a mejorar" +
      "Resultado aportado por la empresa analizada. No constituye una verificación externa ni modifica la nota de este informe.",
    );
    expect(section.querySelectorAll("li")).toHaveLength(0);
  });
});
