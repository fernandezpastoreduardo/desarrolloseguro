/** P7 también lee el almacenamiento persistente del sitio (decisión (b) del usuario). Chromium real, sin red. */
import { existsSync } from "node:fs";
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBeforeChoiceStored } from "./public-audit-v2-before-choice-stored.js";
import { createDefaultPublicAuditTrackerCatalogV2 } from "./public-audit-v2-tracker-recognition-annotator.js";

const chromiumAvailable = existsSync(chromium.executablePath());
const ID = "GA1.1.1234567890.1700000000";

describe.skipIf(!chromiumAvailable)("identificadores guardados en el almacenamiento antes de elegir", () => {
  let browser: Browser;
  beforeAll(async () => { browser = await chromium.launch(); });
  afterAll(async () => { await browser.close(); });

  async function read(script: string) {
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: `<script>${script}</script>` }));
    await page.goto("http://example.org/", { waitUntil: "load" });
    const result = await readBeforeChoiceStored({
      page, cookies: [], siteHostname: "example.org", classifier: createDefaultPublicAuditTrackerCatalogV2().classifier,
      recaptchaLoaded: false,
    });
    await page.close();
    return result;
  }

  it("cuenta el identificador reconocido de localStorage sin sacar su valor", async () => {
    const result = await read(`localStorage.setItem("_ga", "${ID}")`);

    expect(result.stored).toEqual([{ providerId: "google-analytics", provider: "Google Analytics", purpose: "analytics" }]);
    expect(JSON.stringify(result)).not.toContain("1234567890");
  });

  it.each([
    ["sessionStorage, que no es persistente", `sessionStorage.setItem("_ga", "${ID}")`],
    ["una clave no reconocida", `localStorage.setItem("tema", "oscuro-persistente")`],
    ["un valor demasiado corto para identificar", `localStorage.setItem("_ga", "1")`],
  ])("no cuenta %s", async (_case, script) => {
    expect((await read(script)).stored).toEqual([]);
  });
});
