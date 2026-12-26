import { describe, expect, it } from "vitest";
import { fakeBrowser } from "./public-audit-v2-accessibility-collector-doubles.js";
import { createPlaywrightAccessibilityLoadRunner } from "./public-audit-v2-accessibility-collector-playwright.js";

/* Carrera entre la lectura de la página y el enlace CDP (H5): un cambio del DOM en medio no debe tumbar la carga. */

const CODES = ["language_not_declared", "page_title_missing"] as const;
const TARGET = "https://example.org/";

describe("colector de accesibilidad: carrera con el DOM (H5)", () => {
  it("si el DOM cambia entre la lectura y el enlace CDP, la carga se relee y se mide", async () => {
    const browser = fakeBrowser([{
      // Primera lectura: un elemento. Entre medias aparece otro; la segunda lectura y el árbol CDP coinciden.
      snapshots: [[{ tag: "a" }], [{ tag: "a" }, { tag: "a" }]],
      queryNodeIds: [[1, 2], [1, 2]],
    }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    const results = await runLoad("desktop", 1, CODES);

    expect(results).toHaveLength(CODES.length);
    expect(results.some((result) => result.state === "error")).toBe(false);
  });

  it("si un nodo se retira mientras se enlaza, la carga se relee y se mide", async () => {
    const browser = fakeBrowser([{ snapshots: [[{ tag: "a" }]], queryNodeIds: [[1]], goneNodes: 1 }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    await expect(runLoad("desktop", 1, CODES)).resolves.toHaveLength(CODES.length);
  });

  it("si la discrepancia persiste tras los reintentos, la carga falla con un diagnóstico sin valores de la página", async () => {
    const browser = fakeBrowser([{ snapshots: [[{ tag: "a" }]], queryNodeIds: [[1, 2]] }]);
    const runLoad = createPlaywrightAccessibilityLoadRunner({ browser, targetUrl: TARGET, now: () => 0, timeoutMs: 15_000 });

    await expect(runLoad("desktop", 1, CODES)).rejects.toThrow("accessibility_dom_mismatch:count:2/1");
  });
});
