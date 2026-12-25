import { act, render, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lighthouseReportFixture } from "../lighthouse-report-fixture.js";
import { DeferredReportBlocks } from "./deferred-report-blocks.js";
import { PublicAuditReportView as ChunkReportView } from "./public-audit-report-chunk.js";
import { PublicAuditReportView as FullReportView } from "./public-audit-report.js";

const columns = () => document.querySelector(".ds-audit-report__columns")!;
const complete = () => waitFor(() => expect(columns()).not.toHaveAttribute("aria-busy"), { timeout: 4000 });
// `useId` cambia entre montajes: se comparan el texto y la estructura de encabezados, no los identificadores.
const content = () => ({
  text: document.body.textContent,
  headings: screen.getAllByRole("heading").map((heading) => `${heading.tagName} ${heading.textContent}`),
});

afterEach(cleanup);

describe("informe con bloques diferidos", () => {
  it("pinta primero el veredicto y deja los bloques para después del primer pintado", async () => {
    render(<ChunkReportView report={lighthouseReportFixture()} />);
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Resumen del informe" })).toBeInTheDocument();
    expect(columns().children).toHaveLength(0);
    expect(columns()).toHaveAttribute("aria-busy", "true");
    await complete();
    expect(columns().children.length).toBeGreaterThan(0);
  });

  // Dos fotogramas no bastan: la presentación llega después y la petición podía terminar antes del LCP (LHM).
  it("no pide el paquete de los bloques hasta dar margen a que el veredicto se presente", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
    try {
      const load = vi.fn(() => new Promise<never>(() => {}));
      render(<DeferredReportBlocks report={lighthouseReportFixture()} load={load} />);
      act(() => { vi.advanceTimersByTime(80); });
      expect(load).not.toHaveBeenCalled();
      act(() => { vi.advanceTimersByTime(120); });
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("termina con el mismo contenido y el mismo orden que el informe pintado de una vez", async () => {
    render(<FullReportView report={lighthouseReportFixture()} />);
    const full = content();
    cleanup();
    render(<ChunkReportView report={lighthouseReportFixture()} />);
    await complete();
    expect(content()).toEqual(full);
  });

  it("si el paquete de los bloques no carga, lo dice en lugar de dejar el informe a medias en silencio", async () => {
    render(<DeferredReportBlocks report={lighthouseReportFixture()} load={() => Promise.reject(new Error("chunk"))} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo cargar el resto del informe.");
    expect(screen.getByRole("link", { name: "Volver a cargar el informe" })).toBeInTheDocument();
  });
});
