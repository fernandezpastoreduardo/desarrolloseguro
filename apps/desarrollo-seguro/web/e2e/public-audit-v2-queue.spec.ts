import { expect, test } from "@playwright/test";

// Cola visible y que avanza sola: «Esperando turno» sin desplazarse, número que baja sin recargar y paso a análisis.
// La API se simula con page.route; el reloj es simulado para no esperar los 5 s reales.
const JOB = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const API = "**/api/desarrollo-seguro/v1/public-audit-v2";
const snapshot = (patch: Record<string, unknown>): Record<string, unknown> => ({
  jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
  finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const SCREENS = [{ width: 390, height: 844 }, { width: 320, height: 568 }] as const;

for (const viewport of SCREENS) {
  test(`la cola se ve sin desplazarse y baja sola (${viewport.width}x${viewport.height})`, async ({ browser }) => {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const answers = [3, 2, 1, 0].map((queueAhead) => snapshot({ queueAhead }));
    answers.push(snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage: "capture", code: "started" } }));
    let calls = 0;
    await page.route(`${API}/domains/${HOST}/jobs/${JOB}`, async (route) => {
      await route.fulfill({ json: answers[Math.min(calls, answers.length - 1)] });
      calls += 1;
    });
    await page.clock.install();
    await page.goto(`/app/v2/?audit-job=${JOB}&audit-host=${HOST}`);

    const waiting = page.getByRole("heading", { level: 2, name: "Esperando turno" });
    await expect(waiting).toBeVisible();
    await expect(page.getByText("Hay 3 análisis por delante.").first()).toBeVisible();

    // Encima de los pasos, también en el DOM, y dentro de la primera pantalla.
    const order = await page.evaluate(() => {
      const now = document.querySelector(".ds-stage-now");
      const track = document.querySelector(".ds-stage-track");
      return { before: now !== null && track !== null && Boolean(now.compareDocumentPosition(track) & Node.DOCUMENT_POSITION_FOLLOWING) };
    });
    expect(order.before).toBe(true);
    const box = await waiting.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    const number = await page.getByText("Hay 3 análisis por delante.").first().boundingBox();
    expect(number!.y + number!.height).toBeLessThanOrEqual(viewport.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`cola-${viewport.width}-3.png`) });

    for (const ahead of [2, 1]) {
      await page.clock.runFor(5_000);
      await expect(page.getByText(`Hay ${ahead} análisis por delante.`).first()).toBeVisible();
    }
    await page.clock.runFor(5_000);
    await expect(page.getByText("Eres el siguiente.").first()).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.clock.runFor(5_000);
    await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toHaveCount(0);
    await expect(page.locator("[aria-current='step']").first()).toBeVisible();
    await expect(page.locator(".ds-progress__layout")).toHaveAttribute("data-after-queue", "true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
    await page.screenshot({ path: test.info().outputPath(`cola-${viewport.width}-en-marcha.png`) });
    await context.close();
  });
}
