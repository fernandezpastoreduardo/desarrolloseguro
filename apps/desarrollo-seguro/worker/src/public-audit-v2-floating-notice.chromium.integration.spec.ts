import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { hasFloatingCookieNotice } from "./public-audit-v2-floating-notice.js";

const bar = (inner: string, style = "position:fixed;left:0;right:0;bottom:0") =>
  `<div style="${style};background:#fff;padding:8px">${inner}</div>`;
const div = (label: string) => `<div style="display:inline-block;min-width:120px;min-height:32px">${label}</div>`;
const button = (label: string) => `<button style="min-width:120px;min-height:32px">${label}</button>`;

const NOTICES: ReadonlyArray<[string, string]> = [
  ["DIV fijo que solo acepta", bar(`<p>Usamos cookies propias.</p>${div("Aceptar todo")}`)],
  ["DIV fijo de pagar o aceptar", bar(`<p>Usamos cookies.</p>${div("Aceptar")}${div("Suscribirme")}`)],
  ["capa pegada con botón propio", bar(`<p>Fem servir galetes.</p>${button("Som-hi")}`, "position:sticky;top:0")],
  ["privacidad con botón de elección", bar(`<p>Cuidamos tu privacidad.</p>${div("Configurar")}`)],
  ["capa absoluta por encima", bar(`<p>This site uses cookies.</p>${button("Accept")}`, "position:absolute;top:0;z-index:999")],
];

const OTHERS: ReadonlyArray<[string, string]> = [
  ["boletín", bar(`<p>Suscríbete. Consulta la privacidad y las cookies.</p><input type="email">${button("Aceptar")}`)],
  ["boletín sin campo", bar(`<p>Recibe noticias. Política de privacidad.</p>${button("Suscribirme")}${button("Cerrar")}`)],
  ["control de edad", bar(`<p>¿Eres mayor de 18 años? Consulta la privacidad.</p>${button("Sí")}${button("No")}`)],
  ["chat abierto", bar(`<p>Hola. Tratamos tus datos según la privacidad.</p><textarea></textarea>${button("Enviar")}`)],
  ["burbuja de chat", bar(`<p>¿Hablamos? Tu privacidad importa.</p>${button("Abrir chat")}`)],
  ["cabecera fija con enlace a cookies", bar(`<a href="/c">Política de cookies</a>${button("Buscar")}`, "position:fixed;top:0")],
  ["texto y botón sin flotar", `<section><p>Usamos cookies.</p>${button("Aceptar")}</section>`],
  ["flotante con texto y sin botón", bar("<p>Usamos cookies.</p>")],
  ["flotante con botón y sin texto", bar(button("Aceptar"))],
];

describe.skipIf(!existsSync(chromium.executablePath()))("aviso casero por señales combinadas, Chromium real", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });

  const detect = async (body: string): Promise<boolean> => {
    const page = await browser.newPage();
    try {
      await page.setContent(`<!doctype html><meta charset="utf-8"><body><main><h1>Portada</h1></main>${body}</body>`);
      return await hasFloatingCookieNotice(page);
    } finally {
      await page.close();
    }
  };

  it.each(NOTICES)("detecta %s", async (_case, body) => {
    await expect(detect(body)).resolves.toBe(true);
  });

  it.each(OTHERS)("no confunde %s con un aviso", async (_case, body) => {
    await expect(detect(body)).resolves.toBe(false);
  });
});
