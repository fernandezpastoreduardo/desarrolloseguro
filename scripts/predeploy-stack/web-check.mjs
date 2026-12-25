// Pide un análisis desde la web y comprueba que el informe se pinta. Corre dentro de la imagen del navegador.
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { verdictOf } from "./web-verdict.mjs";

const hostname = process.env.STACK_HOSTNAME;
const output = process.env.STACK_OUTPUT;
// Nombre de los ficheros de salida: distinto en cada repetición de un mismo dominio.
const name = process.env.STACK_NAME;
const timeout = Number(process.env.STACK_ANALYSIS_TIMEOUT_SECONDS) * 1000;
if (!hostname || !name || !output || !Number.isFinite(timeout) || timeout <= 0) throw new Error("web_check_configuration_invalid");

const result = { hostname, ok: false, pageErrors: [], httpErrors: [], job: null };
let report = null;
let failJob = () => {};
const jobFailed = new Promise((resolve) => { failJob = resolve; });

const browser = await chromium.launch({ headless: true, args: ["--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on("pageerror", (error) => result.pageErrors.push(error.name));
page.on("response", async (response) => {
  const path = new URL(response.url()).pathname;
  if (!path.startsWith("/api/")) return;
  if (response.status() >= 400) result.httpErrors.push(`${response.status()} ${path.replace(/[0-9a-f-]{36}/gu, ":id")}`);
  if (!response.ok()) return;
  const body = await response.json().catch(() => null);
  if (path.includes("/jobs/") && body) {
    const { state, errorCode, failureCategory, progress } = body;
    result.job = { state, errorCode, failureCategory: failureCategory ?? null, progress };
    if (state === "failed") failJob();
  }
  if (path.includes("/reports/") && body) report = body;
});

const started = Date.now();
try {
  await page.goto("http://development-security-web:8080/app/v2/", { waitUntil: "domcontentloaded" });
  await page.getByLabel("Dominio a analizar").waitFor({ timeout: 30_000 });
  const notice = page.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
  if (await notice.count()) await notice.getByRole("button", { name: "Entendido" }).click();
  await page.getByLabel("Dominio a analizar").fill(hostname);
  await page.getByRole("button", { name: "Auditar", exact: true }).click();
  await page.waitForURL(/audit-job=/u, { timeout: 30_000 });
  const painted = page.getByRole("navigation", { name: "Navegación del informe V2" }).waitFor({ timeout }).then(() => "painted");
  const outcome = await Promise.race([painted, jobFailed.then(() => "failed")]);
  painted.catch(() => {});
  if (outcome === "painted") {
    await page.locator("h1").first().waitFor({ timeout: 30_000 });
    await page.waitForTimeout(3_000);
    result.heading = (await page.locator("h1").first().innerText()).trim();
    result.alerts = await page.getByRole("alert").count();
    Object.assign(result, verdictOf({ job: result.job, report, pageErrors: result.pageErrors }));
    result.reportStatus = report?.status ?? null;
    if (!result.ok) result.limitations = report?.limitations ?? null;
  } else {
    result.failure = "job_failed";
  }
} catch (error) {
  result.failure = error?.name === "TimeoutError" ? "timeout" : String(error?.message ?? "unknown").split("\n")[0].slice(0, 200);
}
result.seconds = Math.round((Date.now() - started) / 1000);
await page.screenshot({ path: `${output}/${name}.png`, fullPage: true }).catch(() => {});
writeFileSync(`${output}/${name}.txt`, await page.locator("body").innerText().catch(() => ""));
if (report !== null) writeFileSync(`${output}/${name}.report.json`, JSON.stringify(report, null, 2));
writeFileSync(`${output}/${name}.result.json`, JSON.stringify(result, null, 2));
process.stdout.write(`web_check ${JSON.stringify(result)}\n`);
await browser.close();
process.exitCode = result.ok ? 0 : 1;
