/**
 * Captura de la evidencia visual con Chromium real sobre páginas sintéticas cargadas con `setContent`: sin red.
 */
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captureVisualEvidence, visualEvidenceWanted } from "./public-audit-v2-visual-evidence-capture.js";
import { isVisualEvidenceCapture } from "./public-audit-v2-visual-evidence-transport.js";
import { INTEGRATED_TRACKER_COOKIE_RECOGNIZER } from "./privacy-tracker-catalog.js";
import { CONSENT_STAGE_LOAD_VIEWPORT } from "./public-audit-v2-browser-context.js";

let browser: Browser;
beforeAll(async () => { browser = await chromium.launch(); }, 60_000);
afterAll(async () => { await browser.close(); });

async function withPage<T>(html: string, run: (page: Page) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ viewport: CONSENT_STAGE_LOAD_VIEWPORT });
  try {
    const page = await context.newPage();
    await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: html }));
    await page.goto("https://example.org/ruta?secreto=1#x");
    return await run(page);
  } finally {
    await context.close();
  }
}

const now = () => new Date("2026-12-25T10:00:00.000Z");
const capture = (html: string) => withPage(html, (page) => captureVisualEvidence(page, now));

describe("captura de la evidencia visual", () => {
  it("devuelve los dos recortes en JPEG con la URL sin consulta ni fragmento", async () => {
    const result = await capture("<h1>Portada</h1>");
    expect(isVisualEvidenceCapture(result)).toBe(true);
    expect(result).toMatchObject({ url: "https://example.org/ruta", capturedAt: "2026-12-25T10:00:00.000Z", equivalentLayer: false });
  }, 60_000);

  it("tapa los campos de formulario, también en shadow DOM abierto", async () => {
    const field = "position:absolute;left:300px;top:250px;width:600px;height:200px;font-size:60px;background:white;color:red";
    const page = (value: string) => `<input style="${field}" value="${value}"><div id="h"></div><script>
      h.attachShadow({mode:"open"}).innerHTML='<textarea style="position:absolute;left:0;top:680px;width:900px;height:200px">${value}</textarea>';
    </script>`;
    const [first, second] = [await capture(page("persona@example.org")), await capture(page("otra cosa distinta"))];
    expect(first!.images).toEqual(second!.images);
  }, 60_000);

  it.each([
    ["barra fija inferior", `<div style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#333">x</div>`, true],
    ["diálogo central", `<div role="dialog" style="position:absolute;left:400px;top:300px;width:550px;height:300px">x</div>`, true],
    ["capa modal en shadow DOM", `<div id="h"></div><script>h.attachShadow({mode:"open"}).innerHTML='<div aria-modal="true" style="position:fixed;left:500px;top:400px;width:50px;height:50px">x</div>'</script>`, true],
    ["botón flotante pequeño", `<div style="position:fixed;right:10px;bottom:10px;width:60px;height:60px">x</div>`, false],
    ["cabecera fija", `<header style="position:fixed;top:0;left:0;right:0;height:80px">x</header>`, false],
    ["capa oculta", `<div style="position:fixed;inset:0;visibility:hidden">x</div>`, false],
  ])("capa equivalente: %s", async (_name, html, expected) => {
    expect((await capture(html))!.equivalentLayer).toBe(expected);
  }, 60_000);
});

describe("cuándo se captura", () => {
  const probe = { status: "read" as const, observedMs: 5000, firstVisibleMs: null, withoutScrolling: null, options: [], unclassifiedOverlay: false, cookieFirstSeen: [] };
  const analytics = [{ name: "_ga", domain: "example.org" }];
  const wanted = (p: Parameters<typeof visualEvidenceWanted>[0], cookies = analytics) =>
    visualEvidenceWanted(p, cookies, INTEGRATED_TRACKER_COOKIE_RECOGNIZER, "example.org");

  it("sin aviso y con cookies no exentas", () => { expect(wanted(probe)).toBe(true); });
  it("no con aviso visto, sonda fallida o ausente, ni sin cookies no exentas", () => {
    expect(wanted({ ...probe, firstVisibleMs: 100 })).toBe(false);
    expect(wanted({ ...probe, status: "failed" })).toBe(false);
    expect(wanted(undefined)).toBe(false);
    expect(wanted(probe, [{ name: "PHPSESSID", domain: "example.org" }])).toBe(false);
  });
  // Un elemento fijo con texto de privacidad o cookies y un control podría ser un aviso no reconocido: no se afirma «sin aviso».
  // Un botón de WhatsApp, un chat o «volver arriba» no llevan ese texto, la sonda no lo marca y la captura sigue (prueba de la sonda:
  // `public-audit-v2-notice-probe.chromium.integration.spec.ts`, casos «unmarkedOverlay» y «chatWidget»).
  it("no con un elemento superpuesto sin clasificar, sí con uno inocuo (la sonda lo deja en false)", () => {
    expect(wanted({ ...probe, unclassifiedOverlay: true })).toBe(false);
    expect(wanted({ ...probe, unclassifiedOverlay: false })).toBe(true);
  });
});
