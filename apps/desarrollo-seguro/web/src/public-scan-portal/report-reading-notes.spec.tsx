import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicReport, PublicReportHistoryEntry } from "./public-scan-contract.js";
import { PUBLIC_REPORT } from "./public-scan-portal.fixtures.js";
import { ReportReadingNotes } from "./report-reading-notes.js";

const report: PublicReport = {
  ...PUBLIC_REPORT,
  completedAt: "2026-11-29T10:00:00.000Z",
  expiresAt: "2026-11-29T11:00:00.000Z",
  scope: ["/", "/careers"],
  certification: null,
  ethicsAssessment: {
    ...PUBLIC_REPORT.ethicsAssessment,
    interpretation: "Interpretación del informe para lectura pública.",
  },
} as PublicReport;

const historyEntry: PublicReportHistoryEntry = {
  id: "123e4567-e89b-42d3-a456-426614174123",
  hostname: "example.com",
  profileVersion: "domain-v5",
  completedAt: "2026-11-28T10:00:00.000Z",
  expiresAt: "2026-11-28T11:00:00.000Z",
  verdict: "pass",
  globalAssessment: {
    policyVersion: "mvp-global-v2",
    status: "scored",
    score: 85,
    legalViolationAccredited: false,
    weights: { ethics: 50, privacy: 50 },
    ethicsCoverage: { assessedCriteria: 8, totalCriteria: 8 },
    privacyCoverage: { assessedCriteria: 3, unknownCriteria: 0, notApplicableCriteria: 2, totalCriteria: 5 },
  },
  score: 80,
  assessedCriteria: 8,
  totalCriteria: 8,
  certificationState: null,
};

describe("ReportReadingNotes", () => {
  afterEach(cleanup);

  it("renders verdict, dates, source, profile, scope, disclaimer and interpretation in order", () => {
    const { container } = render(<ReportReadingNotes report={report} state="fresh" />);

    expect(container.querySelector(".ds-portal__verdict")).toHaveAttribute("data-verdict", report.verdict);
    expect(screen.getByText("Vigente")).toBeVisible();
    expect(screen.getByText("En revisión · el análisis no pudo completar todas las comprobaciones")).toBeVisible();

    const metadata = container.querySelector(".ds-portal__metadata");
    expect(metadata).not.toBeNull();
    expect(within(metadata as HTMLElement).getByText("29 nov 2026, 11:00")).toBeVisible();
    expect(within(metadata as HTMLElement).getByText("29 nov 2026, 12:00")).toBeVisible();
    expect(within(metadata as HTMLElement).getByText("Origen indicado en el registro")).toBeVisible();
    expect(within(metadata as HTMLElement).getByText("controls-v3")).toBeVisible();

    expect(screen.getByRole("heading", { name: "Alcance observado" })).toBeVisible();
    const scope = container.querySelector(".ds-portal__scope");
    expect(scope).not.toBeNull();
    expect(within(scope as HTMLElement).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["/", "/careers"]);
    expect(screen.getByText("Un resultado vigente describe solo las rutas y señales incluidas en este informe. No acredita la seguridad completa del sitio.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Cómo se calcula esta nota" })).toBeVisible();
    expect(screen.getByText("Interpretación del informe para lectura pública.")).toBeVisible();

    const verdict = container.querySelector(".ds-portal__verdict");
    expect(verdict?.compareDocumentPosition(metadata as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(container.querySelector(".ds-portal__scope")?.nextElementSibling?.className).toBe("ds-portal__disclaimer");
  });

  it("labels non-fresh reports as historical and does not duplicate metadata", () => {
    const { container } = render(<ReportReadingNotes report={report} state="stale" />);

    expect(screen.getByText("Histórico")).toBeVisible();
    expect(screen.getAllByText("Última observación")).toHaveLength(1);
    expect(container.querySelectorAll(".ds-portal__metadata")).toHaveLength(1);
  });

  it("renders supplied history once and marks its current report", () => {
    const { container } = render(<ReportReadingNotes report={report} state="fresh" history={[historyEntry]} />);

    expect(container.querySelectorAll(".ds-portal__history")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Historial de observaciones" })).toBeVisible();
    expect(container.querySelector(".ds-portal__history-list li")).toHaveAttribute("data-current", "false");
  });

  it("omits the optional history section when history is missing or empty", () => {
    const { container, rerender } = render(<ReportReadingNotes report={report} state="fresh" />);
    expect(container.querySelector(".ds-portal__history")).toBeNull();

    rerender(<ReportReadingNotes report={report} state="fresh" history={[]} />);
    expect(container.querySelector(".ds-portal__history")).toBeNull();
  });
});
