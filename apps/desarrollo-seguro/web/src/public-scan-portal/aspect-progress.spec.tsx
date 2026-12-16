import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AspectProgress } from "./aspect-progress.js";
import { createInitialPublicAuditProgress } from "@desarrolloseguro/core/public-audit-progress";

const ASPECTS = ["Legalidad", "Privacidad", "Seguridad", "Rendimiento"];

describe("AspectProgress", () => {
  afterEach(cleanup);

  it("presents all aspects as pending when progress is absent", () => {
    const { container } = render(<AspectProgress />);
    const list = screen.getByRole("list", { name: "Progreso de las comprobaciones" });
    const items = within(list).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual(ASPECTS.map((label) => `${label}: pendiente`));
    expect(items.every((item) => item.getAttribute("data-state") === "pending" && item.getAttribute("aria-busy") === "true")).toBe(true);
    expect(container.querySelectorAll(".ds-portal__spinner")).toHaveLength(4);
  });

  it("preserves running and complete states, order, and spinner visibility", () => {
    const progress = createInitialPublicAuditProgress();
    progress.aspects.privacy = "running";
    progress.aspects.security = "complete";
    progress.aspects.performance = "complete";
    const { container } = render(<AspectProgress progress={progress} />);
    const list = screen.getByRole("list", { name: "Progreso de las comprobaciones" });
    const items = within(list).getAllByRole("listitem");

    expect(items.map((item) => item.textContent)).toEqual([
      "Legalidad: pendiente",
      "Privacidad: en curso",
      "Seguridad: comprobado",
      "Rendimiento: comprobado",
    ]);
    expect(items.map((item) => item.getAttribute("data-state"))).toEqual([
      "pending", "running", "complete", "complete",
    ]);
    expect(items.map((item) => item.getAttribute("aria-busy"))).toEqual([
      "true", "true", "false", "false",
    ]);
    expect(container.querySelectorAll(".ds-portal__spinner")).toHaveLength(2);
    expect(container.querySelectorAll('.ds-portal__spinner[aria-hidden="true"]')).toHaveLength(2);
  });

  it("renders all completed aspects without spinners", () => {
    const progress = createInitialPublicAuditProgress();
    progress.aspects.ethics = "complete";
    progress.aspects.privacy = "complete";
    progress.aspects.security = "complete";
    progress.aspects.performance = "complete";
    const { container } = render(<AspectProgress progress={progress} />);

    expect(screen.getAllByText(/: comprobado$/u)).toHaveLength(4);
    expect(container.querySelectorAll(".ds-portal__spinner")).toHaveLength(0);
  });
});
