import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { collectPublicAuditV2LiPanelControls } from "./public-audit-v2-li-options-panel-collector.js";
import { readPublicAuditV2LiPanel, type PublicAuditV2LiPanelPage } from "./public-audit-v2-li-options-panel-reader.js";
import { readPublicAuditV2LiOptions } from "./public-audit-v2-li-options-page-reader.js";

/*
 * Chromium real con una página de prueba servida por `page.route` (sin red externa; el lector solo cuenta frames HTTP). Comprueba que el colector de solo lectura
 * lee el estado visible de los controles y que el lector lo interpreta de extremo a extremo.
 */
const chromiumAvailable = existsSync(chromium.executablePath());

const PANEL = `
<div><p>Interés legítimo: medición de audiencia</p><input type="checkbox" aria-label="Activar" checked></div>
<div><p>Interés legítimo: personalización</p><label><input type="checkbox"> Me opongo</label></div>
<div><p>Publicidad personalizada</p><input type="checkbox" checked aria-label="Activar"></div>
<div><p>Interés legítimo: terceros</p><div role="switch" aria-checked="false" aria-label="Activar" tabindex="0" style="width:40px;height:20px"></div></div>
`;

const UNREADABLE_PANEL = `
<div><p>Interés legítimo: terceros</p><div role="switch" aria-label="Activar" tabindex="0" style="width:40px;height:20px"></div></div>
`;

describe.skipIf(!chromiumAvailable)("public audit V2 LI options panel Chromium integration", () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser?.close();
  });

  async function readPanel(body: string) {
    const context = await browser.newContext({ javaScriptEnabled: true });
    try {
      const page = await context.newPage();
      await page.route("https://cmp-fixture.test/**", (route) =>
        route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html><html lang="es"><body><main>${body}</main></body></html>`,
        }),
      );
      await page.goto("https://cmp-fixture.test/");
      const port: PublicAuditV2LiPanelPage = {
        frames: () =>
          page.frames().map((frame) => ({
            url: () => frame.url(),
            evaluate: (pageFunction) => frame.evaluate(pageFunction),
          })),
      };
      return await readPublicAuditV2LiPanel(port, collectPublicAuditV2LiPanelControls);
    } finally {
      await context.close();
    }
  }

  it("reads direct, inverted and switch-based LI options from the visible panel", async () => {
    const reading = await readPanel(PANEL);
    expect(reading.status).toBe("measured");
    if (reading.status !== "measured") return;
    expect(reading.options).toEqual([
      { semantics: "direct", state: "active" },
      { semantics: "inverted", state: "active" },
      { semantics: "direct", state: "inactive" },
    ]);
  });

  it("is not evaluable when a legitimate-interest switch has no readable state", async () => {
    await expect(readPanel(UNREADABLE_PANEL)).resolves.toEqual({ status: "not_evaluable", reason: "state_unreadable" });
  });

  it("the page reader used by the observation reads the same panel from a real page without interacting", async () => {
    const context = await browser.newContext({ javaScriptEnabled: true });
    try {
      const page = await context.newPage();
      await page.route("https://cmp-fixture.test/**", (route) =>
        route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!doctype html><html lang="es"><body><main>${PANEL}</main></body></html>`,
        }),
      );
      await page.goto("https://cmp-fixture.test/");
      await expect(readPublicAuditV2LiOptions(page)).resolves.toEqual({
        status: "measured",
        options: [
          { semantics: "direct", state: "active" },
          { semantics: "inverted", state: "active" },
          { semantics: "direct", state: "inactive" },
        ],
      });
    } finally {
      await context.close();
    }
  });

  it("is not evaluable when the panel is not present", async () => {
    await expect(readPanel("<p>Sin panel</p>")).resolves.toEqual({ status: "not_evaluable", reason: "panel_not_found" });
  });
});
