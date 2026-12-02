import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstEntryNotice } from "./first-entry-notice.js";

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;
const originalLocalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");

beforeEach(() => {
  const entries = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
      clear: () => entries.clear(),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (originalShowModal) {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: originalShowModal,
    });
  } else {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  }
  if (originalClose) {
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: originalClose,
    });
  } else {
    delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
  }
  if (originalLocalStorage) {
    Object.defineProperty(window, "localStorage", originalLocalStorage);
  } else {
    Reflect.deleteProperty(window, "localStorage");
  }
});

describe("FirstEntryNotice", () => {
  it("shows the informational notice with a policy link and prevents dismissal with Escape", () => {
    render(<FirstEntryNotice />);

    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleDescription(
      "No usamos cookies que envíen o vendan información a nadie en esta web.",
    );
    expect(screen.getByRole("img", { name: "DesarrolloSeguro.org" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Política de privacidad" })).toHaveAttribute(
      "href",
      "/desarrollo-seguro/politica-de-privacidad.html",
    );
    expect(screen.getByRole("link", { name: "Política de privacidad" })).toHaveAttribute(
      "rel",
      "noopener noreferrer",
    );

    const cancel = new Event("cancel", { cancelable: true });
    dialog.dispatchEvent(cancel);
    expect(cancel.defaultPrevented).toBe(true);
    expect(dialog).toHaveAttribute("open");
  });

  it("uses native modal methods and closes the dialog when the component unmounts", () => {
    const showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    });
    const close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    });
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value: showModal,
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: close,
    });

    const { unmount } = render(<FirstEntryNotice />);
    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    expect(showModal).toHaveBeenCalledOnce();
    expect(dialog).toHaveAttribute("open");

    unmount();

    expect(close).toHaveBeenCalledOnce();
    expect(dialog).not.toHaveAttribute("open");
  });

  it("does not close a dialog that has already been closed", () => {
    const close = vi.fn();
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value: close,
    });

    const { unmount } = render(<FirstEntryNotice />);
    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    dialog.removeAttribute("open");

    unmount();

    expect(close).not.toHaveBeenCalled();
  });

  it("remains available if storage reads fail and dismisses for the current visit if writes fail", () => {
    vi.spyOn(window.localStorage, "getItem").mockImplementation(() => {
      throw new Error("storage_unavailable");
    });
    vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("storage_unavailable");
    });

    const { unmount } = render(<FirstEntryNotice />);
    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    expect(dialog).toHaveAttribute("open");

    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));

    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
    unmount();
    render(<FirstEntryNotice />);
    expect(screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .toBeInTheDocument();
  });

  it("keeps the notice dismissed after an accepted visit", () => {
    const { unmount } = render(<FirstEntryNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));

    expect(window.localStorage.getItem("ds-first-entry-notice-dismissed")).toBe("1");
    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
    unmount();
    render(<FirstEntryNotice />);
    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
  });
});
