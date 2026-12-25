import { expect, test, type Page, type Route } from "@playwright/test";

const JOB = "22222222-2222-4222-8222-222222222222";
const REPORT = "33333333-3333-4333-8333-333333333333";
const HOST = "example.org";
const PROGRESS_URL = `/app/v2/?audit-job=${JOB}&audit-host=${HOST}`;
const JOB_ROUTE = `**/api/desarrollo-seguro/v1/public-audit-v2/domains/${HOST}/jobs/${JOB}`;
const REPORT_ROUTE = `**/api/desarrollo-seguro/v1/public-audit-v2/reports/${REPORT}`;

type Snapshot = Record<string, unknown>;
const snapshot = (patch: Snapshot): Snapshot => ({
  jobId: JOB, hostname: HOST, state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
  finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null, ...patch,
});
const running = (stage: string, code: string): Snapshot =>
  snapshot({ state: "running", startedAt: "2026-12-15T10:00:05.000Z", progress: { stage, code } });

/** Adelanta el reloj simulado hasta que se cumpla la condición: cada consulta termina en tiempo real antes de programar la siguiente. */
async function advanceUntil(page: Page, done: () => Promise<boolean>, stepMs = 30_000): Promise<void> {
  for (let i = 0; i < 80; i += 1) {
    if (await done()) return;
    await page.clock.runFor(stepMs);
    await page.waitForTimeout(120);
  }
  throw new Error("La condición no llegó a cumplirse");
}
const visible = (page: Page, text: string | RegExp) => async () => page.getByText(text).first().isVisible();

type Step = Snapshot | "network" | { status: number };

/** Sirve un paso por consulta; el último se repite. */
async function serve(page: Page, steps: Step[]): Promise<void> {
  let calls = 0;
  await page.route(JOB_ROUTE, async (route: Route) => {
    const step = steps[Math.min(calls, steps.length - 1)]!;
    calls += 1;
    if (step === "network") return route.abort("connectionreset");
    if ("status" in step && typeof step.status === "number" && Object.keys(step).length === 1) {
      return route.fulfill({ status: step.status, contentType: "application/json", body: JSON.stringify({ message: "x" }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(step) });
  });
}

test.describe("cola", () => {
  test("shows how many analyses are ahead, updates on polling and survives a reload", async ({ page }) => {
    await serve(page, [snapshot({ queueAhead: 2 }), snapshot({ queueAhead: 1 }), snapshot({ queueAhead: 0 }), running("capture", "started")]);
    await page.clock.install();
    await page.goto(PROGRESS_URL);
    // La frase está dos veces a propósito: la línea visible y la región aria-live, que es la única que anuncia.
    const queueLine = page.locator(".ds-stage-now__queue");
    await expect(queueLine).toHaveText("Hay 2 análisis por delante.");
    await expect(page.locator(".ds-progress__live")).toContainText("Hay 2 análisis por delante.");
    await expect(page.locator("[aria-live]").filter({ has: queueLine })).toHaveCount(0);
    await expect(page.getByText(/dejarla abierta o cerrarla y volver más tarde con este mismo enlace/u)).toBeVisible();
    await advanceUntil(page, visible(page, "Hay 1 análisis por delante."), 1_000);
    await page.reload();
    await expect(queueLine).toHaveText(/Hay \d análisis por delante\.|Eres el siguiente\./u);
    await advanceUntil(page, visible(page, "Eres el siguiente."), 1_000);
    await advanceUntil(page, async () => (await page.getByText("Eres el siguiente.").count()) === 0);
    await expect(page.getByText("por delante")).toHaveCount(0);
    await expect(page.getByText("Eres el siguiente.")).toHaveCount(0);
  });

  test("an API without the queue count still works (no queue line, same page)", async ({ page }) => {
    await serve(page, [snapshot({})]);
    await page.goto(PROGRESS_URL);
    await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
    await expect(page.getByText(/por delante|Eres el siguiente/u)).toHaveCount(0);
  });
});

for (const [name, failure] of [["network drop", "network"], ["server 5xx", { status: 503 }]] as const) {
  test(`${name} in the middle of the analysis explains itself and recovers`, async ({ page }) => {
    await serve(page, [running("capture", "started"), failure, failure, failure, failure, running("consent", "started")]);
    await page.clock.install();
    await page.goto(PROGRESS_URL);
    const track = page.getByRole("list", { name: "Pasos del análisis" });
    await expect(track.locator("li[data-stage='capture']")).toContainText("En curso");
    await advanceUntil(page, visible(page, "No conseguimos consultar el estado ahora."));
    await expect(page.getByText("No conseguimos consultar el estado ahora.")).toBeVisible();
    await expect(page.getByText(/El análisis no se pierde/u)).toBeVisible();
    // La última pantalla conocida sigue visible.
    await expect(track.locator("li[data-stage='capture']")).toContainText("En curso");
    await advanceUntil(page, async () => (await track.locator("li[data-stage='consent']").innerText()).includes("En curso"));
    await expect(track.locator("li[data-stage='consent']")).toContainText("En curso");
    await expect(page.getByText("No conseguimos consultar el estado ahora.")).toHaveCount(0);
  });
}

test("when the status never loads the user gets a clear error and can retry", async ({ page }) => {
  await serve(page, [{ status: 502 }, { status: 502 }, { status: 502 }, { status: 502 }, running("capture", "started")]);
  await page.clock.install();
  await page.goto(PROGRESS_URL);
  await advanceUntil(page, async () => page.getByRole("heading", { level: 1, name: "No conseguimos consultar el estado de este análisis" }).isVisible());
  await expect(page.getByRole("link", { name: "Solicitar análisis" })).toBeVisible();
  await advanceUntil(page, async () => (await page.getByRole("list", { name: "Pasos del análisis" }).count()) > 0);
  await expect(page.getByRole("list", { name: "Pasos del análisis" }).locator("li[data-stage='capture']")).toContainText("En curso");
});

test("a job that ended in error says what happened and what to do", async ({ page }) => {
  await serve(page, [snapshot({ state: "failed", startedAt: "2026-12-15T10:00:05.000Z", finishedAt: "2026-12-15T10:01:00.000Z", errorCode: "lease_expired" })]);
  await page.goto(PROGRESS_URL);
  await expect(page.getByRole("heading", { level: 2, name: "El análisis se detuvo" })).toBeVisible();
  await expect(page.getByText("De este intento no se emite informe ni nota.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar de nuevo" })).toBeVisible();
});

test("a job that does not exist says so and offers a way out", async ({ page }) => {
  await serve(page, [{ status: 404 }]);
  await page.goto(PROGRESS_URL);
  await expect(page.getByRole("heading", { level: 1, name: "No se pudo comprobar el estado de este análisis" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", `/app/v2/?audit-host=${HOST}`);
});

test("a report link that does not exist explains it; a failing service can be retried", async ({ page }) => {
  await page.route(REPORT_ROUTE, (route) => route.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  // Sin informe completo se consulta su resumen; «no encontrado» exige que tampoco exista.
  await page.route(`${REPORT_ROUTE}/summary`, (route) => route.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: /No se encontró el informe solicitado/u })).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", `/app/v2/?audit-host=${HOST}`);
  await expect(page.getByRole("button", { name: "Volver a intentarlo" })).toHaveCount(0);

  await page.unroute(REPORT_ROUTE);
  await page.route(REPORT_ROUTE, (route) => route.abort("connectionreset"));
  await page.goto(`/app/v2/?audit-report=${REPORT}&audit-host=${HOST}`);
  await expect(page.getByRole("heading", { level: 1, name: "No se pudo cargar el informe ahora." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Volver a intentarlo" })).toBeVisible();
});
