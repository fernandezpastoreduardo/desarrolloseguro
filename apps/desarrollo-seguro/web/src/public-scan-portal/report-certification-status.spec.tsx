import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicReport } from "./public-scan-contract.js";
import { ReportCertificationStatus } from "./report-certification-status.js";

type Certification = NonNullable<PublicReport["certification"]>;

const createCertification = (overrides: Partial<Certification> = {}): Certification => ({
  policyVersion: "beta-0.1",
  state: "pending",
  latestAssessmentStatus: "pending",
  score: null,
  lastCheckedAt: "2026-11-29T10:00:00.000Z",
  certifiedReportId: null,
  ...overrides,
});

describe("ReportCertificationStatus", () => {
  afterEach(cleanup);

  it("renders nothing when certification is absent", () => {
    const { container } = render(
      <ReportCertificationStatus certification={null} visible />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the parent hides the certification", () => {
    const { container } = render(
      <ReportCertificationStatus
        certification={createCertification()}
        visible={false}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["pending", "En revisión", "Todavía no hay evidencia suficiente para emitir el sello."],
    ["active", "Certificación beta activa", "El último informe elegible mantiene el sello verificable."],
    ["suspended", "Certificación suspendida", "El sello permanece oculto hasta obtener una evaluación elegible."],
  ] as const)("renders the %s label and explanation", (state, label, explanation) => {
    render(
      <ReportCertificationStatus
        certification={createCertification({ state })}
        visible
      />,
    );

    expect(screen.getByRole("heading", { name: label })).toBeVisible();
    expect(screen.getByText(explanation)).toBeVisible();
    expect(document.querySelector(".ds-portal__certification")).toHaveAttribute("data-state", state);
  });

  it("renders the evaluation date and a pending score", () => {
    render(
      <ReportCertificationStatus
        certification={createCertification()}
        visible
      />,
    );

    expect(screen.getByText("Última evaluación: 29 nov 2026, 11:00 · puntuación pendiente")).toBeVisible();
  });

  it("renders a numeric score", () => {
    render(
      <ReportCertificationStatus
        certification={createCertification({ state: "active", score: 94 })}
        visible
      />,
    );

    expect(screen.getByText("Última evaluación: 29 nov 2026, 11:00 · 94/100")).toBeVisible();
  });
});
