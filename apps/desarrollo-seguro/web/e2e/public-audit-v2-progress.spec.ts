import { expect, test, type Page } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { E2E_HOST } from "./support/e2e-origin.js";

const JOB = "11111111-1111-4111-8111-111111111111";
const HOST = "example.org";
const PROGRESS_URL = `/app/v2/?audit-job=${JOB}&audit-host=${HOST}`;
const JOB_ROUTE = `**/api/desarrollo-seguro/v1/public-audit-v2/domains/${HOST}/jobs/${JOB}`;

type Snapshot = Record<string, unknown>;
const snapshot = (patch: Snapshot): Snapshot => ({
  jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
  finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const running = (stage: string, code: string): Snapshot =>
  snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage, code } });

/** Sirve los estados en orden; el último se repite. Devuelve el contador de consultas. */
async function serveJob(page: Page, states: Snapshot[]): Promise<{ calls: () => number }> {
  let calls = 0;
  await page.route(JOB_ROUTE, async (route) => {
    const state = states[Math.min(calls, states.length - 1)];
    calls += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(state) });
  });
  return { calls: () => calls };
}

test("follows a job through its steps, resumes after a reload and ends failed with a way out", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  const job = await serveJob(page, [
    snapshot({}),
    running("capture", "started"),
    running("consent", "partial"),
    running("luna_analysis", "started"),
    snapshot({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "consent_incomplete", failureCategory: "timeout_page" }),
  ]);
  await page.clock.install();
  await page.goto(PROGRESS_URL);

  const track = page.getByRole("list", { name: "Pasos del análisis" });
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
  await expect(track.getByText("Pendiente")).toHaveCount(7);

  await page.clock.runFor(5_000);
  const capture = track.locator("li[data-stage='capture']");
  await expect(capture).toHaveAttribute("aria-current", "step");
  await expect(capture).toContainText("En curso");
  await expect(track.locator("li[data-stage='navigation']")).toContainText("Superado");

  await page.clock.runFor(5_000);
  await expect(track.locator("li[data-stage='consent']")).toContainText("Incompleto");
  await expect(page.getByText(/ha comprobado solo una parte/u)).toBeVisible();

  // Una recarga a mitad reanuda el sondeo con el mismo identificador y sin guardar nada en el navegador.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeVisible();
  await expect(track.locator("li[aria-current='step']")).toHaveCount(1);
  expect(await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length, cookie: document.cookie })))
    .toEqual({ local: 0, session: 0, cookie: "" });

  await page.clock.runFor(5_000);
  await expect(page.getByText("La página no terminó de responder dentro del tiempo previsto para esta observación. La comprobación quedó incompleta.")).toBeVisible();
  await expect(page.getByText("De este intento no se emite informe ni nota.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar de nuevo" })).toHaveAttribute("href", "/app/v2/");
  await expect(page.getByRole("link", { name: "Consultar historial" })).toHaveAttribute("href", `/app/v2/?audit-host=${HOST}`);
  await expect(page.getByRole("link", { name: "Abrir el informe" })).toHaveCount(0);
  await expect(page).toHaveURL(PROGRESS_URL);
  expect(job.calls()).toBeGreaterThanOrEqual(5);
  expect([...hosts]).toEqual([E2E_HOST]);
});

test("never shows the queue while running and never goes back across the real engine sequence", async ({ page }) => {
  await serveJob(page, [
    running("navigation", "started"),
    running("deterministic_checks", "completed"),
    running("capture", "started"),
    running("assembly", "completed"),
  ]);
  await page.clock.install();
  await page.goto(PROGRESS_URL);
  const track = page.getByRole("list", { name: "Pasos del análisis" });
  await expect(page.getByRole("heading", { level: 2, name: "Visitar la web" })).toBeVisible();

  await page.clock.runFor(5_000);
  await expect(page.getByRole("heading", { level: 2, name: "Anotar qué ocurre" })).toBeVisible();
  await expect(page.getByText("Esperando turno")).toHaveCount(0);

  // Tras las mediciones, «Anotar» aparece En curso a la espera de su started real (P-4); «Probar el aviso» sigue Pendiente.
  await expect(track.locator("li[data-stage='deterministic_checks']")).toContainText("Superado");
  await expect(track.locator("li[data-stage='capture']")).toContainText("En curso");
  await expect(track.locator("li[data-stage='consent']")).toContainText("Pendiente");
  await expect(track.getByText("Pendiente")).toHaveCount(3);
  await expect(track.getByText("En curso")).toHaveCount(1);

  await page.clock.runFor(5_000);
  await expect(page.getByRole("heading", { level: 2, name: "Anotar qué ocurre" })).toBeVisible();
  await expect(track.locator("li[data-stage='capture']")).toContainText("En curso");
  await expect(track.locator("li[data-stage='deterministic_checks']")).toContainText("Superado");
  await expect(track.getByText("Pendiente")).toHaveCount(3);

  await page.clock.runFor(5_000);
  await expect(page.getByRole("heading", { level: 2, name: "Montar el informe" })).toBeVisible();
  await expect(track.getByText("Pendiente")).toHaveCount(0);
  await expect(track.getByText("En curso")).toHaveCount(0);
});

test("is reachable with the keyboard and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await serveJob(page, [snapshot({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed" })]);
  await page.goto(PROGRESS_URL);
  const retry = page.getByRole("button", { name: "Reintentar" });
  await expect(retry).toBeVisible();
  await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).focus();
  await page.keyboard.press("Tab");
  await expect(retry).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Solicitar de nuevo" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Consultar historial" })).toBeFocused();

  await serveJob(page, [running("capture", "started")]);
  await page.reload();
  await expect(page.getByText("Qué estamos comprobando")).toBeVisible();
  await expect(page.locator(".ds-stage-now__pulse")).toHaveCount(0);
});

test("rejects a malformed link without calling the API", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/api/")) apiCalls.push(request.url());
  });
  await page.goto(`/app/v2/?audit-job=nope&audit-host=${HOST}`);
  await expect(page.getByRole("alert")).toContainText("El enlace de este análisis no es válido");
  await expect(page.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", "/app/v2/");
  expect(apiCalls).toEqual([]);
});

test("opens the incomplete report automatically without a reload", async ({ page }) => {
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  const reportId = "123e4567-e89b-42d3-a456-426614174200";
  await serveJob(page, [running("capture", "started"), snapshot({ state: "incomplete", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", reportId })]);
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/reports/${reportId}`, async (route) => {
    await route.fulfill({ json: publicAuditReportV2Fixture("incomplete") });
  });
  await page.clock.install();
  await page.goto("/app/v2/");
  await page.goto(PROGRESS_URL);
  await expect(page.locator("li[data-stage='capture']")).toHaveAttribute("aria-current", "step");
  await page.evaluate(() => {
    const region = document.querySelector<HTMLElement>(".ds-audit-v2__announcement");
    if (region === null || region.textContent !== "") throw new Error("La región de aviso debe montarse vacía.");
    (window as Window & { transitionMarker?: boolean; liveRegion?: Element }).transitionMarker = true;
    (window as Window & { liveRegion?: Element }).liveRegion = region;
  });
  await page.clock.runFor(5_000);
  // P-3b: tras la transición en vivo se ve un momento el estado final antes de abrir el informe.
  await expect(page.getByRole("heading", { level: 2, name: "Informe listo" })).toBeVisible();
  await expect(page.getByText("Superado", { exact: true })).toHaveCount(7);
  await expect(page).toHaveURL(PROGRESS_URL);
  await page.clock.runFor(1_500);
  await expect(page).toHaveURL(`/app/v2/?audit-report=${reportId}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: HOST })).toBeFocused();
  await expect(page.getByText(`El análisis ha terminado. Se muestra el informe de ${HOST}.`)).toHaveCount(1);
  expect(await page.evaluate(() => (window as Window & { transitionMarker?: boolean }).transitionMarker)).toBe(true);
  expect(await page.evaluate(() => {
    const window_ = window as Window & { liveRegion?: Element };
    return document.querySelectorAll(".ds-audit-v2__announcement").length === 1
      && document.querySelector(".ds-audit-v2__announcement") === window_.liveRegion;
  })).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL("/app/v2/");
  expect([...hosts]).toEqual([E2E_HOST]);
});

test.describe("follows the active stage on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  const inViewport = (page: Page, stage: string) => page.evaluate((name) => {
    const rect = document.querySelector(`li[data-stage='${name}']`)?.getBoundingClientRect();
    return rect !== undefined && rect.top >= -1 && rect.bottom <= window.innerHeight + 1;
  }, stage);

  test("keeps the active stage in view with an animated glyph and without moving the focus", async ({ page }) => {
    await serveJob(page, [
      running("capture", "started"),
      running("consent", "started"),
      running("luna_analysis", "started"),
      running("assembly", "started"),
    ]);
    await page.clock.install();
    await page.goto(PROGRESS_URL);
    const track = page.getByRole("list", { name: "Pasos del análisis" });
    await expect(track.locator("li[data-stage='capture']")).toHaveAttribute("aria-current", "step");
    const focusBefore = await page.evaluate(() => document.activeElement?.tagName);

    for (const stage of ["consent", "luna_analysis", "assembly"]) {
      await page.clock.runFor(5_000);
      await expect(track.locator(`li[data-stage='${stage}']`)).toHaveAttribute("aria-current", "step");
      await expect.poll(() => inViewport(page, stage)).toBe(true);
      await expect(track.locator("svg.is-animated")).toHaveCount(1);
      await expect(track.locator(`li[data-stage='${stage}'] svg.is-animated`)).toHaveAttribute("aria-hidden", "true");
      await expect(track.locator(".ds-stage-track__spinner")).toHaveCount(0);
      expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(focusBefore);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
  });

  test("runs no animation at all with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await serveJob(page, [running("capture", "started")]);
    await page.goto(PROGRESS_URL);
    await expect(page.locator("li[aria-current='step'] svg.is-animated")).toHaveCount(1);
    const names = await page.evaluate(() => document.getAnimations().map((a) => {
      const target = (a.effect as KeyframeEffect | null)?.target as Element | null;
      const anim = a as CSSAnimation & CSSTransition;
      return `${anim.animationName ?? anim.transitionProperty ?? a.constructor.name} en ${target?.className ?? "?"}`;
    }));
    expect(names, `animaciones activas con movimiento reducido: ${names.join(", ")}`).toEqual([]);
  });

  test("animates only the active glyph without reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await serveJob(page, [running("capture", "started")]);
    await page.goto(PROGRESS_URL);
    await expect(page.locator("li[aria-current='step'] svg.is-animated .a-wave")).toHaveCount(1);
    const names = await page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName));
    expect(names).toContain("ds-glyph-wave");
    expect(await page.evaluate(() => document.querySelectorAll(".ds-stage-track li:not([aria-current]) svg.is-animated").length)).toBe(0);
  });

  const animationNames = (page: Page) => page.evaluate(() => document.getAnimations().map((a) => (a as CSSAnimation).animationName).sort());

  test("glows the step in progress next to its icon and shows no transition bar (P-4)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await serveJob(page, [running("capture", "started")]);
    await page.goto(PROGRESS_URL);
    await expect(page.locator("li[aria-current='step'] .ds-stage-track__glow")).toHaveCount(1);
    await expect(page.locator(".ds-stage-track__glow")).toHaveCount(1);
    await expect(page.locator(".ds-stage-now__transition")).toHaveCount(0);
    const names = await animationNames(page);
    expect(names).toContain("ds-stage-glow-lap");
    expect(names).toContain("ds-glyph-wave");
    expect(names).not.toContain("ds-stage-now-sweep");
    await expect(page.locator(".ds-stage-now__pulse")).toHaveCount(0);
  });

  test("glows the next step while waiting for its real start, with no bar (P-4)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await serveJob(page, [running("deterministic_checks", "completed")]);
    await page.goto(PROGRESS_URL);
    await expect(page.locator("li[data-stage='capture'][aria-current='step'] .ds-stage-track__glow")).toHaveCount(1);
    await expect(page.locator("li[data-stage='capture']")).toContainText("En curso");
    await expect(page.locator(".ds-stage-now__transition")).toHaveCount(0);
    expect(await animationNames(page)).not.toContain("ds-stage-now-sweep");
  });

  test("moves only the indeterminate bar once the final phase has completed (P-4)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await serveJob(page, [running("assembly", "completed")]);
    await page.goto(PROGRESS_URL);
    await expect(page.locator(".ds-stage-now__transition")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator(".ds-stage-track__glow")).toHaveCount(0);
    expect(await animationNames(page)).toEqual(["ds-stage-now-sweep"]);
  });

  test("keeps both indications visible and static with reduced motion (P-4)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await serveJob(page, [running("capture", "started")]);
    await page.goto(PROGRESS_URL);
    const glow = page.locator("li[aria-current='step'] .ds-stage-track__glow");
    await expect(glow).toBeVisible();
    expect(await glow.evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe("2px");
    expect(await animationNames(page)).toEqual([]);

    await serveJob(page, [running("assembly", "completed")]);
    await page.reload();
    const bar = page.locator(".ds-stage-now__transition");
    await expect(bar).toBeVisible();
    expect(await bar.evaluate((e) => getComputedStyle(e).backgroundImage)).toContain("radial-gradient");
    expect(await animationNames(page)).toEqual([]);
  });
});


const FAILED = (patch: Snapshot = {}): Snapshot =>
  snapshot({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "capture_failed", ...patch });
const ANALYSIS_REQUESTS = `**/api/desarrollo-seguro/v1/public-audit-v2/domains/${HOST}/analysis-requests`;
const NEW_JOB = "33333333-3333-4333-8333-333333333333";

test.describe("failed analysis view", () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`fits ${viewport.width}px in ${scheme} without horizontal overflow`, async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ colorScheme: scheme });
        await serveJob(page, [FAILED({ failureCategory: "restricted_access" })]);
        await page.goto(PROGRESS_URL);
        await expect(page.getByText("Se observó una respuesta que impidió completar el acceso durante la observación.", { exact: false })).toBeVisible();
        await expect(page.getByText("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.")).toHaveCount(1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth)).toBe(true);
        if (process.env.DS_FAILURE_SHOTS) await page.screenshot({ path: `${process.env.DS_FAILURE_SHOTS}/failed-${viewport.width}-${scheme}.png`, fullPage: true });
      });
    }
  }

  test("shows the approved internal-failure cause and omits the common phrase", async ({ page }) => {
    await serveJob(page, [FAILED({ failureCategory: "internal_failure" })]);
    await page.goto(PROGRESS_URL);
    await expect(page.getByText("La observación no pudo completarse por un problema técnico de DesarrolloSeguro. Esta comprobación no se ha podido evaluar.")).toBeVisible();
    await expect(page.getByText("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.")).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/capture_failed|Fallo interno|Error de red/u);
  });

  test("shows a probe timeout literal with the common phrase exactly once", async ({ page }) => {
    await serveJob(page, [FAILED({ failureCategory: "timeout_probe" })]);
    await page.goto(PROGRESS_URL);
    await expect(page.getByText("No se pudo completar una de las comprobaciones dentro del tiempo previsto. La observación quedó incompleta.", { exact: false })).toBeVisible();
    await expect(page.getByText("El resultado no permite determinar la presencia ni la ausencia de un incumplimiento.")).toHaveCount(1);
  });

  test("retry sends one request for the same domain and opens the new job", async ({ page }) => {
    await serveJob(page, [FAILED()]);
    const posts: string[] = [];
    await page.route(ANALYSIS_REQUESTS, async (route) => {
      posts.push(route.request().postData() ?? "");
      await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ jobId: NEW_JOB, hostname: HOST, targetUrl: `https://${HOST}/`, state: "queued" }) });
    });
    await page.goto(PROGRESS_URL);
    await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(page).toHaveURL(`/app/v2/?audit-job=${NEW_JOB}&audit-host=${HOST}`);
    expect(posts).toHaveLength(1);
  });

  test("a rejected retry shows the reason and allows trying again", async ({ page }) => {
    await serveJob(page, [FAILED()]);
    await page.route(ANALYSIS_REQUESTS, (route) => route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: "rate_limited" }) }));
    await page.goto(PROGRESS_URL);
    await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
    await page.getByRole("button", { name: "Reintentar" }).click();
    await expect(page.getByRole("alert")).toContainText("Has hecho demasiadas solicitudes");
    await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();
    await expect(page).toHaveURL(PROGRESS_URL);
  });
});
