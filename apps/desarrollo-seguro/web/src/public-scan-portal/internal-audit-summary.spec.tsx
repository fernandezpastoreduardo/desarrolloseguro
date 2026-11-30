import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { InternalAuditCriterionId, InternalAuditPublicSummary } from "./public-scan-contract.js";
import { InternalAuditSummary } from "./internal-audit-summary.js";

const CRITERION_IDS: InternalAuditCriterionId[] = [
  "infrastructure.tls", "infrastructure.headers", "infrastructure.network",
  "application.dependencies", "application.secrets", "authentication.authorization",
  "quality.e2e", "quality.accessibility", "performance.page_load",
  "privacy.cookies", "privacy.third_parties", "privacy.consent",
  "ethics.transparency", "ai.disclosure",
];

function summary(
  statuses: InternalAuditPublicSummary["criteria"][number]["status"][] = CRITERION_IDS.map(() => "pass"),
  observedAt: string | null = "2026-11-30T11:46:15.089Z",
): InternalAuditPublicSummary {
  return {
    policyVersion: "internal-audit-public-v1",
    status: "complete",
    observedAt,
    criteria: CRITERION_IDS.map((id, index) => ({ id, status: statuses[index] ?? "unknown" })),
  };
}

describe("InternalAuditSummary", () => {
  afterEach(cleanup);

  it("presents all 14 complete criteria, their statuses, groups and observation date accessibly", () => {
    render(<InternalAuditSummary
      summary={summary([
        "pass", "fail", "unknown", "not_applicable",
        ...CRITERION_IDS.slice(4).map(() => "pass" as const),
      ])}
      state="complete"
    />);

    const section = screen.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" });
    expect(section).toHaveAttribute("data-status", "complete");
    expect(section).toHaveAttribute("aria-busy", "false");
    expect(section.querySelectorAll("li")).toHaveLength(14);
    expect(screen.getByRole("heading", { name: "Conexión y protección" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Aplicación y acceso" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Uso y experiencia" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Datos e información" })).toBeVisible();
    expect(within(section).getByRole("status")).toHaveTextContent(/Revisión completada el 30 nov 2026/u);
    expect(within(section).getAllByText("Correcto")).toHaveLength(11);
    expect(within(section).getByText("Atención")).toBeVisible();
    expect(within(section).getByText("En revisión")).toBeVisible();
    expect(within(section).getByText("No aplica")).toBeVisible();
  });

  it("shows unknown criteria pending with one progress indicator while running", () => {
    render(<InternalAuditSummary
      summary={{ ...summary([], null), status: "review", criteria: CRITERION_IDS.map((id) => ({ id, status: "unknown" })) }}
      state="running"
    />);

    const section = screen.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" });
    expect(section).toHaveAttribute("data-status", "running");
    expect(section).toHaveAttribute("aria-busy", "true");
    expect(within(section).getByRole("status")).toHaveTextContent("El informe se está actualizando.");
    expect(section.querySelectorAll(".ds-portal__spinner")).toHaveLength(1);
    expect(within(section).getAllByText("Pendiente")).toHaveLength(14);
  });

  it("preserves available prior criterion states while a refresh is running", () => {
    render(<InternalAuditSummary summary={summary()} state="running" />);

    const section = screen.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" });
    expect(section).toHaveAttribute("data-status", "running");
    expect(within(section).getAllByText("Correcto")).toHaveLength(14);
    expect(within(section).queryByText("Pendiente")).not.toBeInTheDocument();
  });

  it("does not show stale criteria during review and handles a missing completion date", () => {
    render(<InternalAuditSummary summary={summary()} state="review" />);

    const section = screen.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" });
    expect(section).toHaveAttribute("data-status", "review");
    expect(section).toHaveTextContent("En revisión · todavía no hay un resultado vigente para mostrar.");
    expect(within(section).getAllByText("En revisión")).toHaveLength(14);
    expect(within(section).queryByText("Correcto")).not.toBeInTheDocument();
  });

  it("preserves complete state when the observation date is unavailable", () => {
    render(<InternalAuditSummary summary={summary(undefined, null)} state="complete" />);

    expect(screen.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" }))
      .toHaveAttribute("data-status", "complete");
    expect(screen.getByText("Revisión completada; la fecha no está disponible.")).toBeVisible();
  });
});
