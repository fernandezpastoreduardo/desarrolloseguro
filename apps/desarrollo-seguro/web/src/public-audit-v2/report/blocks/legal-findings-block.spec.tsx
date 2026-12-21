import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1,
  PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1,
} from "../../legal-texts/approved-legal-texts.js";
import { legalPresentationReport } from "../../test-support/legal-report-fixture.js";
import { publicAuditReportV2Fixture } from "../public-audit-report-test-fixture.js";
import { LegalFindingsBlock } from "./legal-findings-block.js";
import { selectLegalFindings } from "./legal-findings-presenter.js";

function renderLegal(observedAt?: string | null) {
  const model = selectLegalFindings(legalPresentationReport(observedAt));
  if (model === null) throw new Error("el fixture legal debe producir un modelo");
  return render(<LegalFindingsBlock model={model} />);
}

describe("selectLegalFindings", () => {
  it("no devuelve modelo cuando no hay incumplimientos legales acreditados", () => {
    expect(selectLegalFindings(publicAuditReportV2Fixture("complete"))).toBeNull();
  });

  it("separa la descripción propia del bloque jurídico común", () => {
    const model = selectLegalFindings(legalPresentationReport());
    expect(model?.cards).toHaveLength(1);
    expect(model?.cards[0]?.description).not.toMatch(/Calificación legal|no se acumula/u);
    expect(model?.cards[0]?.heading).toBe("Incumplimiento legal acreditado: cookies de seguimiento antes de elegir");
  });
});

describe("LegalFindingsBlock", () => {
  afterEach(cleanup);

  it("pinta la tarjeta siempre visible, fuera de cualquier plegable, con nivel legal acreditado", () => {
    const { container } = renderLegal();
    const region = screen.getByRole("region", { name: "Incumplimientos legales acreditados" });
    expect(region).toHaveAttribute("data-level", "legal-proven");
    expect(container.querySelector("details")).toBeNull();
    expect(within(region).getByRole("article", { name: /cookies de seguimiento antes de elegir/iu })).toBeVisible();
  });

  it("muestra el descargo y las condiciones de medición literales junto a la fecha", () => {
    renderLegal();
    expect(screen.getByText(PUBLIC_AUDIT_LEGAL_FINDING_DISCLAIMER_V1)).toBeInTheDocument();
    expect(screen.getByText(PUBLIC_AUDIT_BROWSER_MEASUREMENT_CONDITIONS_V1, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/Fecha de observación:/u).closest("p")).toHaveTextContent("10 dic 2026, 10:00 UTC.");
  });

  it("dice que la fecha no está disponible en lugar de inventarla", () => {
    renderLegal(null);
    expect(screen.getByText("Fecha de observación no disponible.")).toBeInTheDocument();
  });

  it("no contiene anclas ni cifras económicas: la cuantía vive solo en el bloque común", () => {
    const { container } = renderLegal();
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.textContent).not.toContain("€");
    expect(container.textContent).not.toMatch(/Calificación legal|Organismo competente/u);
  });

  it("cita las fuentes con su título visible, sin enlazarlas", () => {
    renderLegal();
    expect(screen.getAllByText(/Fuentes:/u)[0]?.closest("p")).toHaveTextContent("Ley 34/2002 (texto consolidado)");
  });
});
