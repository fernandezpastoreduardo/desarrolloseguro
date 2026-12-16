import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportCategoryCard, type ReportCategoryCardProps } from "./report-category-card.js";

const baseCard: ReportCategoryCardProps = {
  categoryId: "ethics",
  title: "Legalidad",
  label: "Legalidad",
  score: 0,
  scoreLabel: "0/100 · 2 de 2 aspectos evaluados",
  assessedCriteria: 2,
  totalCriteria: 2,
  progress: null,
  evidenceLabel: "Resultados destacados de Legalidad",
  evidenceRows: [
    { id: "legal-1", status: "fail", statusLabel: "Problema detectado", label: "Servicios externos" },
  ],
  performanceProfiles: [],
  legalFindings: [],
  isExpanded: false,
  onOpen: vi.fn(),
};

describe("ReportCategoryCard", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.stubGlobal("IntersectionObserver", undefined);
  });

  it.each([
    ["ethics", "Legalidad"],
    ["privacy", "Privacidad"],
    ["security", "Seguridad"],
    ["performance", "Rendimiento"],
  ] as const)("renders the existing card identity for %s", (categoryId, title) => {
    render(<ReportCategoryCard {...baseCard} categoryId={categoryId} title={title} />);

    expect(screen.getByRole("heading", { name: title })).toBeVisible();
    expect(screen.getByText("0/100 · 2 de 2 aspectos evaluados")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ver detalle" })).toHaveAttribute("data-category-id", categoryId);
  });

  it.each(["pending", "running"] as const)("renders accessible %s progress without changing the evidence label", (progress) => {
    render(<ReportCategoryCard {...baseCard} progress={progress} />);

    const row = document.querySelector(".ds-portal__category-evidence li");
    expect(row).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText(progress === "running" ? "En curso" : "Pendiente")).toBeVisible();
    expect(screen.getByText("Servicios externos")).toBeVisible();
  });

  it("renders mobile and desktop profile metrics and missing scores", () => {
    render(<ReportCategoryCard
      {...baseCard}
      categoryId="performance"
      title="Rendimiento"
      progress="complete"
      evidenceRows={[]}
      performanceProfiles={[
        { label: "Móvil", score: 97, evidenceSummary: "LCP: 1.4 s" },
        { label: "Ordenador", score: null, evidenceSummary: "faltan métricas" },
      ]}
    />);

    expect(screen.getByText("97/100")).toBeVisible();
    expect(screen.getByText("Sin puntuación")).toBeVisible();
    expect(screen.getByText("LCP: 1.4 s")).toBeVisible();
    expect(screen.getByText("faltan métricas")).toBeVisible();
    expect(document.querySelectorAll(".ds-portal__category-evidence li")).toHaveLength(2);
    expect(document.querySelector(".ds-portal__category-evidence li")).not.toHaveAttribute("aria-busy");
  });

  it("renders accredited legal findings and opens the requested detail", () => {
    const onOpen = vi.fn();
    render(<ReportCategoryCard
      {...baseCard}
      onOpen={onOpen}
      legalFindings={[{ id: "cookie-before-consent", title: "Cookies de seguimiento previas al consentimiento" }]}
    />);

    expect(screen.getByText("1 incumplimiento legal acreditado")).toBeVisible();
    expect(screen.getByText("Incumplimiento legal acreditado")).toBeVisible();
    expect(screen.getByText("Cookies de seguimiento previas al consentimiento")).toBeVisible();
    expect(document.querySelector(".ds-portal__report-category")).toHaveAttribute("data-legal-violation", "true");
    fireEvent.click(screen.getByRole("button", { name: "Ver detalle" }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});
