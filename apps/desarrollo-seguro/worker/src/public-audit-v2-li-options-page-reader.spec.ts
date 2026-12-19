import type { Page } from "playwright";
import { describe, expect, it } from "vitest";
import { readPublicAuditV2LiOptions } from "./public-audit-v2-li-options-page-reader.js";

type FrameStub = { url: string; evaluate: () => Promise<unknown> };
// El lector llama a `url()` y `evaluate()` de cada frame: el stub los expone como en Playwright.

/** Página falsa: solo expone `frames()` con `url()` y `evaluate()`, que es lo que usa el lector. */
function pageWith(frames: FrameStub[]): Page {
  const asFrames = frames.map((frame) => ({ url: () => frame.url, evaluate: frame.evaluate }));
  return { frames: () => asFrames } as unknown as Page;
}

const CONTROL = { label: "Activar", context: "Interés legítimo: medición de audiencia", checked: true };

describe("readPublicAuditV2LiOptions con página falsa", () => {
  it("devuelve la lectura medida del panel visible", async () => {
    const page = pageWith([{ url: "https://example.org/", evaluate: async () => [CONTROL] }]);
    await expect(readPublicAuditV2LiOptions(page)).resolves.toEqual({ status: "measured", options: [{ semantics: "direct", state: "active" }] });
  });

  it("un frame que falla da no evaluable con motivo, sin lanzar", async () => {
    const page = pageWith([{ url: "https://example.org/", evaluate: async () => { throw new Error("detached"); } }]);
    await expect(readPublicAuditV2LiOptions(page)).resolves.toEqual({ status: "not_evaluable", reason: "panel_read_failed" });
  });

  it("una respuesta mal formada da no evaluable", async () => {
    const page = pageWith([{ url: "https://example.org/", evaluate: async () => ({ localKeys: [] }) }]);
    await expect(readPublicAuditV2LiOptions(page)).resolves.toEqual({ status: "not_evaluable", reason: "panel_read_failed" });
  });

  it("un frame que no responde antes del plazo da no evaluable", async () => {
    const page = pageWith([{ url: "https://example.org/", evaluate: () => new Promise(() => undefined) }]);
    await expect(readPublicAuditV2LiOptions(page, 20)).resolves.toEqual({ status: "not_evaluable", reason: "panel_read_failed" });
  });

  it("una página sin frames HTTP da panel no encontrado", async () => {
    await expect(readPublicAuditV2LiOptions(pageWith([]))).resolves.toEqual({ status: "not_evaluable", reason: "panel_not_found" });
  });

  it("si la propia página no puede listar frames, no lanza", async () => {
    const page = { frames: () => { throw new Error("closed"); } } as unknown as Page;
    await expect(readPublicAuditV2LiOptions(page)).resolves.toEqual({ status: "not_evaluable", reason: "panel_read_failed" });
  });
});
