import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CategoryDetailsDialog } from "./category-details-dialog.js";

describe("CategoryDetailsDialog", () => {
  afterEach(() => {
    cleanup();
  });

  it("focuses the close button, locks scrolling, and restores focus and scrolling on close", () => {
    const trigger = document.createElement("button");
    document.body.append(trigger);
    trigger.focus();
    document.body.style.overflow = "auto";
    const onClose = vi.fn();

    const { unmount } = render(
      <CategoryDetailsDialog detailsId="category-details" title="Privacidad" onClose={onClose}>
        <p>Contenido existente del informe</p>
      </CategoryDetailsDialog>,
    );

    expect(screen.getByRole("dialog", { name: "Privacidad" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Cerrar detalle" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    unmount();

    expect(document.body.style.overflow).toBe("auto");
    expect(trigger).toHaveFocus();
    trigger.remove();
    document.body.style.overflow = "";
  });

  it("closes from Escape, the close button, or the backdrop, but not from inside the dialog", () => {
    const onClose = vi.fn();
    const { container } = render(
      <CategoryDetailsDialog detailsId="category-details" title="Privacidad" onClose={onClose}>
        <p>Contenido existente del informe</p>
      </CategoryDetailsDialog>,
    );
    const backdrop = container.querySelector(".ds-portal__category-modal-backdrop");
    const dialog = screen.getByRole("dialog", { name: "Privacidad" });

    fireEvent.click(screen.getByText("Contenido existente del informe"));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(backdrop!);
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cerrar detalle" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);

    expect(dialog).toBeVisible();
  });
});
