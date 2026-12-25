import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

// Recorrido integrado con API y PostgreSQL REALES (sin page.route). Solo se ejecuta con DS_E2E_REAL_API=1, el proxy de
// Vite apuntando a la API real (DEVELOPMENT_SECURITY_API_PROXY_TARGET) y la base preparada con
// reaudit-complete.example.org (informe completo de hace 2 min) y reaudit-incomplete.example.org (incompleto de hace 2 min),
// sin trabajos en cola ni en curso y sin Worker; DS_E2E_PG_CONTAINER es el contenedor PostgreSQL efímero (docker exec psql) con el
// que se simula que el Worker termina trabajos. Detalle en agentic-guidelines/desarrollo-seguro/public-audit-v2-admission.md.
test.skip(process.env.DS_E2E_REAL_API !== "1", "requiere API y base reales");
const SHOT_DIR = process.env.DS_E2E_SHOT_DIR;
const PG = process.env.DS_E2E_PG_CONTAINER ?? "";

/** Simula al Worker: termina (como fallidos) los trabajos pendientes, todos o solo el más antiguo. */
function finishPending(oldestOnly = false): void {
  const where = oldestOnly
    ? "id = (SELECT id FROM public.ds_public_audit_jobs WHERE state IN ('queued','running') ORDER BY queued_at LIMIT 1)"
    : "state IN ('queued','running')";
  execFileSync("docker", ["exec", PG, "psql", "-U", "postgres", "-d", "development_security_test_runtime", "-v", "ON_ERROR_STOP=1", "-c",
    `UPDATE public.ds_public_audit_jobs SET state='failed', public_error_code='capture_failed', finished_at=now(), lease_until=NULL, lease_token=NULL WHERE ${where}`], { stdio: "pipe" });
}

async function audit(page: Page, hostname: string): Promise<void> {
  await page.goto("/app/v2/");
  await page.getByLabel("Dominio a analizar").fill(hostname);
  await page.getByRole("button", { name: "Auditar" }).click();
}

test.describe.configure({ mode: "serial" });

test("two queued analyses: the first is next, the second sees one ahead", async ({ page }) => {
  await audit(page, "queue-a.example.org");
  await expect(page).toHaveURL(/audit-job=/u);
  await expect(page.getByText("Eres el siguiente.")).toBeVisible({ timeout: 15_000 });
  await audit(page, "queue-b.example.org");
  await expect(page.getByText("Hay 1 análisis por delante.")).toBeVisible({ timeout: 15_000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/real-api-queue-one-ahead.png` });
});

test("re-auditing a complete report of 2 minutes shows that report with the notice, without a new job", async ({ page }) => {
  await audit(page, "reaudit-complete.example.org");
  await expect(page).toHaveURL(/audit-report=.*audit-reused=1/u, { timeout: 15_000 });
  await expect(page.getByText("Este resultado corresponde a un informe ya existente. No se inicia un análisis nuevo con esta consulta.")).toBeVisible();
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/real-api-reaudit-complete.png` });
});

test("re-auditing an incomplete report of 2 minutes queues a new analysis", async ({ page }) => {
  await audit(page, "reaudit-incomplete.example.org");
  await expect(page).toHaveURL(/audit-job=/u);
  await expect(page).not.toHaveURL(/audit-reused/u);
  await expect(page.getByText(/Hay \d+ análisis? por delante\.|Eres el siguiente\./u)).toBeVisible({ timeout: 15_000 });
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/real-api-reaudit-incomplete-queued.png` });
});

test.describe("pending analyses per origin (API and PostgreSQL real)", () => {
  test.skip(PG === "", "requiere DS_E2E_PG_CONTAINER");

  test("a fifth pending analysis is refused with a plain message, and finishing one frees the slot", async ({ page }) => {
    finishPending();
    for (let n = 1; n <= 4; n += 1) {
      await audit(page, `pending-${n}.example.org`);
      await expect(page).toHaveURL(/audit-job=/u);
    }
    await audit(page, "pending-5.example.org");
    await expect(page.getByText("Ya tienes 4 análisis en marcha. Podrás pedir otro cuando termine uno de ellos.")).toBeVisible();
    await expect(page).not.toHaveURL(/audit-job=/u);
    if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/real-api-pending-limit.png` });
    finishPending(true);
    await page.getByRole("button", { name: "Auditar" }).click();
    await expect(page).toHaveURL(/audit-job=/u, { timeout: 15_000 });
  });

  test("seven webs one after another all pass while the previous analyses finish", async ({ page }) => {
    finishPending();
    for (let n = 1; n <= 7; n += 1) {
      await audit(page, `seven-${n}.example.org`);
      await expect(page).toHaveURL(/audit-job=/u);
      finishPending();
    }
  });
});
