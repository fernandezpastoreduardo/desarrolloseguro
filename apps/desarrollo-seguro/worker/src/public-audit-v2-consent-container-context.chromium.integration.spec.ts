import { describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { captureConsentStageForLoad } from "./public-audit-v2-consent-stage-capture-executor.js";
import type { PublicAuditV2NoticeSnapshot } from "./public-audit-v2-notice-snapshot.js";

/*
 * Chromium real, sin red: el ejecutor captura los controles de una página renderizada con `page.setContent`. Criterio
 * Q13 (mvp-integration.md, sección 9): un control tiene contexto de consentimiento si está dentro de un contenedor de
 * CMP del catálogo, o dentro de un diálogo (role dialog/alertdialog, o etiqueta genérica con patrón de consentimiento)
 * cuyo texto (primeros 64 caracteres) contiene «cookie(s)». Lo que queda fuera de la captura (shadow DOM, iframes) no
 * recibe contexto: no se infiere.
 */

const SNAPSHOT: PublicAuditV2NoticeSnapshot = {
  truncation: null,
  tcfApiPresent: false,
  scopes: [{ kind: "document", nodes: [{ tag: "div", labelText: "Rechazar" }] }],
};

const SHADOW_SCRIPT = `
<div id="host"></div>
<script>
  const root = document.getElementById("host").attachShadow({ mode: "open" });
  root.innerHTML = '<div role="dialog"><p>Usamos cookies propias.</p><button id="rej-shadow">Rechazar</button><button>Rechazar todo</button></div>';
</script>`;

const PAGE = `
<div id="onetrust-banner-sdk"><button id="rej-onetrust">Rechazar todo</button></div>
<div role="dialog" aria-label="Preferencias"><p>Usamos cookies propias.</p><button id="rej-dialog">Rechazar</button></div>
<section class="cookie-notice"><p>Cookies</p><button id="rej-section">Rechazar</button></section>
<div role="dialog"><p>Suscríbete al boletín de noticias.</p><button id="rej-news">Rechazar</button></div>
<div role="region"><p>Usamos cookies propias.</p><button id="rej-region">Rechazar</button></div>
<div role="dialog"><p>Este diálogo habla de productos y servicios durante varias líneas antes de mencionar las cookies.</p><button id="rej-late">Rechazar</button></div>
<div role="dialog"><p>Usamos cookies propias.</p><button class="only-class">Aceptar todo</button></div>
<div role="dialog"><p>Suscríbete al boletín.</p><button>Aceptar</button></div>
${SHADOW_SCRIPT}`;

describe("consent context (Q13) derived by the executor, Chromium real", () => {
  let browser: Browser;

  it("sets consentContainer per control from the catalog container or the cookie dialog", async () => {
    browser = await chromium.launch();
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.setContent(`<!doctype html><html lang="es"><head><meta charset="utf-8"></head><body>${PAGE}</body></html>`);
      const result = await captureConsentStageForLoad({
        page, context, snapshot: SNAPSHOT, signal: new AbortController().signal,
      });
      if (!("controlNodes" in result)) throw new Error("the capture must not be a read failure in this fixture");
      const nodes = result.controlNodes;
      const byId = (id: string) => nodes.find((node) => node.domId === id);

      expect(byId("rej-onetrust")?.consentContainer).toBe(true);
      expect(byId("rej-dialog")?.consentContainer).toBe(true);
      expect(byId("rej-section")?.consentContainer).toBe(true);
      expect(byId("rej-news")?.consentContainer).toBe(false);
      expect(byId("rej-region")?.consentContainer).toBe(false);
      expect(byId("rej-late")?.consentContainer).toBe(false);
      // Shadow DOM: fuera del alcance de la captura de contexto. No se infiere: no es contexto.
      expect(byId("rej-shadow")?.consentContainer ?? null).not.toBe(true);
      // Sin identificador DOM: mismo criterio, localizado por el nodo de accesibilidad; en shadow DOM tampoco hay contexto.
      const contextWithoutId = (text: string) => nodes.find((node) => node.domId === null && node.text === text)?.consentContainer;
      expect(contextWithoutId("Aceptar todo")).toBe(true);
      expect(contextWithoutId("Aceptar")).toBe(false);
      expect(contextWithoutId("Rechazar todo") ?? null).toBeNull();
      await context.close();
    } finally {
      await browser.close();
    }
  });
});
