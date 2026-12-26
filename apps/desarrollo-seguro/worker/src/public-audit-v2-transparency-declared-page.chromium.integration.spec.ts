import { createServer, type Server } from "node:http";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readPublicAuditV2DeclaredPanel } from "./public-audit-v2-transparency-declared-page.js";

/* Chromium real contra un servidor loopback: sin DNS ni red externa. */
const chromiumLaunches = await chromium.launch().then(async (browser) => { await browser.close(); return true; }, () => false);

/* El panel llega en dos tandas, como los que piden su lista después de abrirse. */
const PAGE = `<!doctype html><meta charset="utf-8"><div role="dialog" id="cookie-banner"><p>Usamos cookies.</p>
<button id="accept">Aceptar todo</button><button id="configure">Configurar</button></div><script>
document.getElementById("accept").addEventListener("click", () => fetch("/pulsado-aceptar"));
document.getElementById("configure").addEventListener("click", () => {
  const add = (text) => { const p = document.createElement("p"); p.textContent = text; document.getElementById("cookie-banner").append(p); };
  add("Primera parte del panel de cookies.");
  setTimeout(() => add("Segunda parte del panel."), 500);
});
</script>`;

/* El botón se ve antes de que el gestor le haya puesto su código: el primer clic se pierde. */
const LATE = PAGE.replace('document.getElementById("configure").addEventListener(', 'const late = (...listener) => setTimeout(() => document.getElementById("configure").addEventListener(...listener), 1500); late(')
  .replace('  setTimeout(() => add("Segunda parte del panel."), 500);\n});', '  setTimeout(() => add("Segunda parte del panel."), 500);\n}, { once: true });');

describe.skipIf(!chromiumLaunches)("lectura del panel en Chromium real", () => {
  let server: Server;
  let browser: Browser;
  let url: string;
  const requested: string[] = [];

  beforeAll(async () => {
    server = createServer((request, response) => {
      requested.push(request.url ?? "");
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(request.url === "/" ? PAGE : request.url === "/tarde" ? LATE : "");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
    await new Promise((resolve) => server?.close(resolve));
  });

  const read = (control: { role: "button"; text: string } | null, budgetMs = 8_000, path = "") => readPublicAuditV2DeclaredPanel({
    url: `${url}${path}`, control, openContext: async () => ({ context: await browser.newContext() }), budgetMs, signal: new AbortController().signal,
  });

  it("espera a que el panel deje de cambiar, sin pulsar «Aceptar»", async () => {
    expect(await read({ role: "button", text: "Configurar" })).toEqual(
      { status: "read", text: "Primera parte del panel de cookies.\nSegunda parte del panel." });
    expect(requested).not.toContain("/pulsado-aceptar");
  });

  it("si el primer clic se pierde, lo repite", async () => {
    expect(await read({ role: "button", text: "Configurar" }, 8_000, "tarde")).toEqual(
      { status: "read", text: "Primera parte del panel de cookies.\nSegunda parte del panel." });
    expect(requested).not.toContain("/pulsado-aceptar");
  });

  it("sin botón que abra un panel no carga nada", async () => {
    const before = requested.length;
    expect(await read(null)).toEqual({ status: "not_read", reason: "not_offered", step: "control" });
    expect(requested).toHaveLength(before);
  });

  it("si el botón no aparece a tiempo dice en qué paso se quedó", async () => {
    expect(await read({ role: "button", text: "Ver nuestros socios" }, 1_500))
      .toEqual({ status: "not_read", reason: "time_limit", step: "button" });
  });
});
