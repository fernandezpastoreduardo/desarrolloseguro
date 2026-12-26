import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { E2E_HOST } from "./support/e2e-origin.js";

// Rediseño del informe (public-audit-v2-report-redesign.md). Informes reales anonimizados; la API se simula con page.route.
const load = (name: string): { reportId: string; hostname: string } =>
  JSON.parse(readFileSync(new URL(`./fixtures/real-reports/${name}.json`, import.meta.url), "utf8"));
const WIDTHS = [{ width: 390, height: 844 }, { width: 1440, height: 900 }] as const;
const SCHEMES = ["light", "dark"] as const;
const CASES = ["paid-alternative", "legal-findings"] as const;

async function open(page: Page, name: string): Promise<void> {
  const report = load(name);
  await page.route("**/public-audit-v2/reports/*", (route) => route.fulfill({ json: report }));
  await page.goto(`/app/v2/?audit-report=${report.reportId}&audit-host=${report.hostname}`);
  await expect(page.getByRole("heading", { level: 1, name: report.hostname })).toBeVisible();
  await expect(page.locator(".ds-audit-report__columns:not([aria-busy])")).toBeVisible();
}

const bottomOf = async (locator: Locator): Promise<number> => {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("Sin caja visible.");
  return box.y + box.height;
};

test("390×844: portada, dominio, cifra, «Provisional» y lo que falta se ven sin desplazarse", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await open(page, "paid-alternative");
  const first = [
    page.getByText(/^Analizamos solo la portada de esta web/u),
    page.getByRole("heading", { level: 1 }),
    page.getByRole("heading", { level: 2, name: /^Evaluación global: \d+ de 100$/u }),
    page.locator(".ds-verdict__score-chips").getByText("Provisional"),
    page.getByText("Falta la parte de Privacidad: no pudimos comprobar qué ocurre después de rechazar."),
  ];
  for (const element of first) expect(await bottomOf(element)).toBeLessThanOrEqual(844);
  await context.close();
});

for (const name of CASES) {
  for (const { width, height } of WIDTHS) {
    for (const colorScheme of SCHEMES) {
      test(`informe real «${name}» (${width}, ${colorScheme}): sin desbordar, sin anclas ni peticiones externas`, async ({ browser }) => {
        const context = await browser.newContext({ colorScheme, viewport: { width, height } });
        const page = await context.newPage();
        const hosts = new Set<string>();
        page.on("request", (request) => hosts.add(new URL(request.url()).host));
        await open(page, name);
        expect(await page.locator("a[href^='#']").count()).toBe(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        expect([...hosts]).toEqual([E2E_HOST]);
        const dir = process.env.DS_E2E_SHOTS_DIR;
        if (dir) await page.screenshot({ path: `${dir}/${name}-${width}-${colorScheme}.png`, fullPage: true, animations: "disabled" });
        await context.close();
      });
    }
  }
}

test("pagar o aceptar: la fila de Privacidad explica que no hay nota", async ({ page }) => {
  await open(page, "paid-alternative");
  await expect(page.locator(".ds-dimension-summary__list li").filter({ hasText: "Privacidad: Sin nota." }))
    .toContainText("no se pudo probar el rechazo");
});

for (const attempted of [false, true]) {
  test(`identificador tras rechazar: la tarjeta pinta qué pasa y qué hacer (bloqueado: ${attempted})`, async ({ page }) => {
    const report = JSON.parse(readFileSync(new URL("./fixtures/identifier-after-reject.json", import.meta.url), "utf8")) as {
      reportId: string; hostname: string; evidence: Record<string, unknown>[];
    };
    for (const row of report.evidence) if (row.type === "identifier_transmission" && attempted) row.attempted = true;
    await page.route("**/public-audit-v2/reports/*", (route) => route.fulfill({ json: report }));
    await page.goto(`/app/v2/?audit-report=${report.reportId}&audit-host=${report.hostname}`);
    const happens = attempted ? "intentó transmitir a un proveedor de seguimiento" : "se acreditó la transmisión a un proveedor de seguimiento";
    await expect(page.getByText(new RegExp(happens, "u")).first()).toBeVisible();
    await expect(page.getByText("Revisar que el rechazo detenga esos envíos.")).toHaveCount(0);
  });
}
