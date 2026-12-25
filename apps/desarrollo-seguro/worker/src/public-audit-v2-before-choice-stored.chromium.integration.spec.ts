/** Qué hay que proteger en la vista cuando carga reCAPTCHA, en Chromium real. Sin red. */
import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBeforeChoiceStored } from "./public-audit-v2-before-choice-stored.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const chromiumAvailable = existsSync(chromium.executablePath());

describe.skipIf(!chromiumAvailable)("reCAPTCHA y lo que hay que proteger en la vista", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });

  it.each([
    ["sin formularios ni campos", "<main><button>Menú</button></main>", "absent"],
    ["campo fuera de form", "<input type='email'>", "present"],
    ["formulario inyectado tras cargar", "<div id=x></div><script>x.innerHTML='<form></form>'</script>", "present"],
    ["campo dentro de un marco", "<iframe srcdoc=\"<input type='text'>\"></iframe>", "present"],
    ["solo lo que inyecta reCAPTCHA", "<textarea class='g-recaptcha-response'></textarea><input type='hidden'>", "absent"],
  ])("%s", async (_case, html, expected) => {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    const result = await readBeforeChoiceStored({
      page, cookies: [{ name: "_GRECAPTCHA", domain: "www.google.com", value: "x".repeat(20), expires: 2_000_000_000 }],
      siteHostname: "example.org", classifier: createDefaultPublicAuditTrackerCatalogV2().classifier,
      recaptchaLoaded: true,
    });
    expect(result.recaptcha).toEqual({ persistentCookie: true, protectedAction: expected });
    await page.close();
  });
});
