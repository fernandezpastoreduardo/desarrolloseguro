import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readSnapshot } from "./public-audit-v2-accessibility-collector-playwright.js";
import { evaluateAccessibilityLoadV1 } from "./public-audit-v2-accessibility-load-evaluator.js";

/*
 * Chromium real con páginas sintéticas cargadas con `setContent` (sin red): un aviso abierto como diálogo modal, con
 * aria-modal e inert en el fondo, o sin aviso, y detrás una página limpia o una con fallos reales de nombre accesible.
 */
const chromiumAvailable = existsSync(chromium.executablePath());

const CLEAN_BODY = `<main><h1>Portada</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Logotipo">
<label for="n">Nombre</label><input id="n" type="text"><a href="/contacto">Contacto</a><button>Buscar</button></main>`;
const BAD_BODY = `<main><h1>Portada</h1><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><input type="text">
<a href="/icono"><svg width="8" height="8"></svg></a><button></button></main>`;
const NOTICE = `Aviso <a href="/privacidad">Política de privacidad</a> <button>Entendido</button>`;

const MODAL_DIALOG = (body: string) => `<!doctype html><html lang="es"><head><title>T</title></head><body>${body}
<dialog id="d"><p>${NOTICE}</p></dialog><script>document.getElementById("d").showModal();</script></body></html>`;
const ARIA_MODAL_INERT = (body: string) => `<!doctype html><html lang="es"><head><title>T</title></head><body>
<div id="app" inert aria-hidden="true">${body}</div><div role="dialog" aria-modal="true" aria-label="Aviso"><p>${NOTICE}</p></div></body></html>`;
const NO_NOTICE = (body: string) => `<!doctype html><html lang="es"><head><title>T</title></head><body>${body}</body></html>`;
/** Fondo ocultado por el propio sitio en un contenedor que no es hermano del aviso: no se puede leer. */
const SITE_HIDES_PAGE = (body: string) => `<!doctype html><html lang="es"><head><title>T</title></head><body>
<div><div aria-hidden="true">${body}</div></div><dialog open><p>${NOTICE}</p></dialog></body></html>`;

describe.skipIf(!chromiumAvailable)("colector de accesibilidad: árbol con aviso modal (Chromium real)", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch({ headless: true }); }, 60_000);
  afterAll(async () => { await browser?.close().catch(() => undefined); });

  async function measure(html: string) {
    const context = await browser.newContext({ viewport: { width: 1350, height: 940 } });
    try {
      const page = await context.newPage();
      await page.setContent(html);
      const snapshot = await readSnapshot(page, await context.newCDPSession(page));
      const results = evaluateAccessibilityLoadV1(
        snapshot,
        { profile: "desktop", loadNumber: 1, requestedUrl: "https://example.org/", finalUrl: "https://example.org/", measuredAt: "2026-12-25T10:00:00.000Z",
          browser: { name: "Chromium", version: "x" }, viewport: { width: 1350, height: 940 }, consentState: "not_interacted" },
        ["image_text_alternative_missing", "form_field_name_missing", "link_or_button_name_missing"],
      );
      return { snapshot, states: Object.fromEntries(results.map((result) => [result.evidence.ruleCode, result.state])) };
    } finally {
      await context.close();
    }
  }

  const SCENARIOS = [
    ["diálogo modal", MODAL_DIALOG],
    ["aria-modal con inert en el fondo", ARIA_MODAL_INERT],
    ["sin aviso", NO_NOTICE],
  ] as const;

  for (const [label, wrap] of SCENARIOS) {
    it(`${label}: una página limpia detrás no recibe acusaciones y se evalúa de verdad`, async () => {
      const { snapshot, states } = await measure(wrap(CLEAN_BODY));
      expect(snapshot.treeUnavailable).toBeUndefined();
      expect(states).toEqual({ image_text_alternative_missing: "evaluated_pass", form_field_name_missing: "evaluated_pass", link_or_button_name_missing: "evaluated_pass" });
    }, 60_000);

    it(`${label}: los fallos reales detrás siguen acusándose`, async () => {
      const { states } = await measure(wrap(BAD_BODY));
      expect(states).toEqual({ image_text_alternative_missing: "evaluated_issue", form_field_name_missing: "evaluated_issue", link_or_button_name_missing: "evaluated_issue" });
    }, 60_000);
  }

  it("sin ningún aviso, un fondo ilegible no se atribuye a un aviso", async () => {
    const { snapshot, states } = await measure(NO_NOTICE(`<div aria-hidden="true">${CLEAN_BODY}</div>`));
    expect(snapshot.treeUnavailable).toBe(true);
    expect(snapshot.noticeObserved).toBeUndefined();
    expect(Object.values(states)).toEqual(["not_evaluable", "not_evaluable", "not_evaluable"]);
  }, 60_000);

  it("si el propio sitio oculta la página y no se puede leer, las comprobaciones de nombre quedan no evaluables", async () => {
    const { snapshot, states } = await measure(SITE_HIDES_PAGE(CLEAN_BODY));
    expect(snapshot.treeUnavailable).toBe(true);
    expect(snapshot.noticeObserved).toBe(true);
    expect(Object.values(states)).toEqual(["not_evaluable", "not_evaluable", "not_evaluable"]);
  }, 60_000);
});
