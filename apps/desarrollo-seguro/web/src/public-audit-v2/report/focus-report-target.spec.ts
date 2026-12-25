import { afterEach, describe, expect, it, vi } from "vitest";
import { focusReportTarget, focusReportTargetWhenPresent, prefersReducedMotion } from "./focus-report-target.js";

describe("focusReportTarget", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  function mountTitle(): HTMLElement {
    document.body.innerHTML = `<article><h3 id="legal-finding-x">Hallazgo</h3></article>`;
    const title = document.getElementById("legal-finding-x") as HTMLElement;
    title.scrollIntoView = vi.fn();
    return title;
  }

  it("desplaza al inicio con animación y da el foco al título sin volver a desplazar", () => {
    const title = mountTitle();
    const focus = vi.spyOn(title, "focus");
    expect(focusReportTarget("legal-finding-x", { doc: document, reducedMotion: false })).toBe("focused");
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(title).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toBe(title);
  });

  it("con movimiento reducido no anima el desplazamiento", () => {
    const title = mountTitle();
    focusReportTarget("legal-finding-x", { doc: document, reducedMotion: true });
    expect(title.scrollIntoView).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });

  it("respeta un tabindex que ya existiera", () => {
    const title = mountTitle();
    title.setAttribute("tabindex", "0");
    focusReportTarget("legal-finding-x", { doc: document, reducedMotion: false });
    expect(title).toHaveAttribute("tabindex", "0");
  });

  it("devuelve not-found si el elemento no existe y no cambia la URL", () => {
    const before = window.location.href;
    expect(focusReportTarget("no-existe", { doc: document, reducedMotion: false })).toBe("not-found");
    expect(window.location.href).toBe(before);
  });

  it("abre los plegables cerrados que contienen el destino, también anidados, y deja abiertos los ya abiertos", () => {
    document.body.innerHTML = `<details id="outer"><summary>a</summary><details id="inner" open><summary>b</summary><h3 id="t">Hecho</h3></details></details>`;
    const title = document.getElementById("t") as HTMLElement;
    title.scrollIntoView = vi.fn();
    focusReportTarget("t", { doc: document, reducedMotion: false });
    expect((document.getElementById("outer") as HTMLDetailsElement).open).toBe(true);
    expect((document.getElementById("inner") as HTMLDetailsElement).open).toBe(true);
    expect(document.activeElement).toBe(title);
  });

  it("no abre un plegable hermano que no contiene el destino", () => {
    document.body.innerHTML = `<details id="other"><summary>a</summary></details><h3 id="t">Hecho</h3>`;
    (document.getElementById("t") as HTMLElement).scrollIntoView = vi.fn();
    focusReportTarget("t", { doc: document, reducedMotion: false });
    expect((document.getElementById("other") as HTMLDetailsElement).open).toBe(false);
  });

  it("si la tarjeta aún no está pintada, la enfoca en cuanto aparece", async () => {
    focusReportTargetWhenPresent("t", { doc: document, reducedMotion: false });
    const title = document.createElement("h3");
    title.id = "t";
    title.scrollIntoView = vi.fn();
    document.body.append(title);
    await vi.waitFor(() => expect(document.activeElement).toBe(title));
    expect(title.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("lee prefers-reduced-motion", () => {
    const win = { matchMedia: vi.fn().mockReturnValue({ matches: true }) } as unknown as Window;
    expect(prefersReducedMotion(win)).toBe(true);
    expect(win.matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
  });
});
