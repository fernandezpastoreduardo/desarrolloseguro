import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FirstEntryNotice } from "./first-entry-notice.js";

const originalShowModal = HTMLDialogElement.prototype.showModal;
const originalClose = HTMLDialogElement.prototype.close;
const originalLocalStorage = Object.getOwnPropertyDescriptor(window, "localStorage");
const NOTICE_COOKIE = "ds-first-entry-notice-dismissed";

function clearNoticeCookie(): void {
  document.cookie = `${NOTICE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

beforeEach(() => {
  clearNoticeCookie();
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
  clearNoticeCookie();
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

// jsdom no implementa Escape en <dialog>: se reproduce la secuencia nativa (cancel y, si nadie lo impide, close).
function pressEscape(dialog: HTMLElement): void {
  act(() => {
    if (!dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) return;
    dialog.removeAttribute("open");
    dialog.dispatchEvent(new Event("close"));
  });
}

describe("FirstEntryNotice", () => {
  it("shows the informational notice with a policy link", () => {
    render(<FirstEntryNotice />);

    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleDescription(
      "Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales. Responsable: Eduardo Fernández Pastor (contacto@desarrolloseguro.org).",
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
  });

  it("closes with Escape without storing anything, so the next visit shows it again", () => {
    const { unmount } = render(<FirstEntryNotice />);

    pressEscape(screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.cookie).not.toContain(NOTICE_COOKIE);
    expect(window.localStorage.getItem(NOTICE_COOKIE)).toBeNull();
    unmount();
    render(<FirstEntryNotice />);
    expect(screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" })).toHaveAttribute("open");
  });

  it("ignores a late close event from a dialog that has been reopened", () => {
    render(<FirstEntryNotice />);
    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });

    act(() => {
      dialog.dispatchEvent(new Event("close"));
    });

    expect(dialog).toBeInTheDocument();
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

  it("migrates the old localStorage acknowledgement and persists dismissal in a technical cookie", () => {
    window.localStorage.setItem(NOTICE_COOKIE, "1");
    const { unmount } = render(<FirstEntryNotice />);
    const dialog = screen.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
    expect(dialog).toHaveAttribute("open");
    expect(window.localStorage.getItem(NOTICE_COOKIE)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));

    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
    expect(document.cookie).toContain(`${NOTICE_COOKIE}=1`);
    expect(window.localStorage.getItem(NOTICE_COOKIE)).toBeNull();
    unmount();
    render(<FirstEntryNotice />);
    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
  });

  it("keeps the notice dismissed after an accepted visit", () => {
    const { unmount } = render(<FirstEntryNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));

    expect(document.cookie).toContain(`${NOTICE_COOKIE}=1`);
    expect(window.localStorage.getItem(NOTICE_COOKIE)).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
    unmount();
    render(<FirstEntryNotice />);
    expect(screen.queryByRole("dialog", { name: "Aviso informativo sobre cookies" }))
      .not.toBeInTheDocument();
  });
});
