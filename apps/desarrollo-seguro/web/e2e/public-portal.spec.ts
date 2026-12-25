import { expect, test, type Page } from "@playwright/test";
import { publicAuditReportV2Fixture } from "../src/public-audit-v2/report/public-audit-report-test-fixture.js";
import { E2E_HOST, E2E_ORIGIN } from "./support/e2e-origin.js";

const JOB_ID = "123e4567-e89b-42d3-a456-426614174000";

const AUTHORIZATION_MISSING = "Debes confirmar que eres titular del sitio o que tienes autorización para solicitar este análisis. El análisis no se iniciará hasta que confirmes esta autorización.";

async function authorizeAndRequest(page: Page): Promise<void> {
  await page.getByRole("checkbox", { name: "Confirmo que soy titular del sitio o que tengo autorización para solicitar este análisis." }).check();
  await page.getByRole("button", { name: "Solicitar análisis" }).click();
}

test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{
    name: "ds-first-entry-notice-dismissed",
    value: "1",
    url: `${E2E_ORIGIN}/`,
    sameSite: "Lax",
  }]);
});

test("shows the first-entry notice once and stores only its acknowledgement", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");

  const notice = page.getByRole("dialog", { name: "Aviso informativo sobre cookies" });
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("img", { name: "DesarrolloSeguro.org" })).toBeVisible();
  await expect(notice).toContainText(
    "Solo usamos cookies propias técnicas: una recuerda el tema que eliges (claro u oscuro) y otra que ya viste este aviso. No usamos cookies de terceros, publicidad ni analítica. No guardan datos sensibles y no vendemos datos personales.",
  );
  await expect(notice.getByRole("link", { name: "Política de privacidad" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/politica-de-privacidad.html",
  );
  expect(await page.evaluate(() => Object.keys(window.localStorage))).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe("");

  await notice.getByRole("button", { name: "Entendido" }).click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(window.localStorage))).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe("ds-first-entry-notice-dismissed=1");
  const acknowledgementCookie = (await context.cookies()).find(
    ({ name }) => name === "ds-first-entry-notice-dismissed",
  );
  expect(acknowledgementCookie?.path).toBe("/");
  expect(acknowledgementCookie?.sameSite).toBe("Lax");
  expect(acknowledgementCookie?.secure).toBe(false);
  expect(acknowledgementCookie?.expires).toBeGreaterThan(Date.now() / 1000 + 364 * 24 * 60 * 60);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await context.close();
});

test("renders the public portal and allows changing its theme", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    requests.push(request.url());
  });

  await page.goto("/");

  await expect(page).toHaveTitle("Desarrollo Seguro · Consulta de informes");
  await expect(
    page.getByRole("link", { name: "Desarrollo Seguro, inicio" }).first(),
  ).toHaveAttribute("href", "/desarrollo-seguro/");
  await expect(page.getByRole("navigation", { name: "Navegación principal" })).toContainText(
    "Qué hacemos",
  );
  const publicNavigation = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(publicNavigation.getByRole("link")).toHaveText([
    "Inicio",
    "Qué hacemos",
    "Para personas",
    "Para empresas",
    "Actualidad",
  ]);
  await expect(publicNavigation.getByRole("link", { name: "Inicio" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/",
  );
  await expect(publicNavigation.getByRole("link", { name: "Qué hacemos" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/metodologia.html",
  );
  await expect(publicNavigation.getByRole("link", { name: "Para empresas" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/para-empresas.html",
  );
  await expect(page.locator(".ds-public-shell-footer").getByRole("link", { name: "Política de privacidad" })).toHaveAttribute(
    "href",
    "/desarrollo-seguro/politica-de-privacidad.html",
  );
  await expect(page.locator(".ds-public-shell-footer")).toContainText("© Desarrollo Seguro · desarrolloseguro.org");
  await expect(
    page.getByRole("heading", { name: "¿Qué se ve desde fuera?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" }),
  ).toBeVisible();
  await expect(
    page.getByText(
      "Si ya hay un informe, lo verás aquí.",
    ),
  ).toBeVisible();

  // Sin cookie, el tema sigue al sistema (Playwright usa "light" por defecto).
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Cambiar a modo oscuro" }).click();
  expect(await root.getAttribute("data-theme")).toBeNull();
  await expect(page.locator(".ds-portal__search label")).toHaveCSS(
    "color",
    "rgb(232, 243, 241)",
  );
  await expect(page.getByRole("button", { name: "Consultar informe" })).toHaveCSS(
    "background-color",
    "rgb(0, 100, 95)",
  );
  await page.getByRole("button", { name: "Cambiar a modo claro" }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  const portalOrigin = new URL(page.url()).origin;
  expect(requests.filter((url) => new URL(url).origin !== portalOrigin)).toEqual([]);
});

test("matches the public navigation on mobile and opens a closable menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");

  const menuToggle = page.getByRole("button", { name: "Abrir menú" });
  await expect(menuToggle).toBeVisible();
  await menuToggle.click();
  const mobileMenu = page.getByRole("dialog", { name: "Navegación principal" });
  await expect(mobileMenu).toBeVisible();
  await expect(mobileMenu.getByRole("link")).toHaveText([
    "Inicio",
    "Qué hacemos",
    "Para personas",
    "Para empresas",
    "Actualidad",
    "Analizar una web",
  ]);
  await mobileMenu.getByRole("button", { name: "Cerrar menú" }).click();
  await expect(mobileMenu).not.toBeVisible();
});

test("links the current portal to read-only V2 history without requesting an audit", async ({ page }) => {
  const apiRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/api/")) apiRequests.push(request.url());
  });

  await page.goto("/");
  const historyLink = page.getByRole("link", { name: "Consultar informes V2 publicados" });
  await expect(historyLink).toBeVisible();
  await expect(historyLink).toHaveAttribute("href", "/app/v2/");
  await expect(page.getByText("Solo consulta informes publicados; no inicia una auditoría.")).toBeVisible();
  expect(apiRequests).toEqual([]);

  await historyLink.click();
  await expect(page).toHaveURL(/\/app\/v2\/$/u);
  await expect(page.getByRole("heading", { level: 1, name: "Mira qué hace una web con tus datos" })).toBeVisible();
  expect(apiRequests).toEqual([]);
});

test("opens the V2 history route directly and shows an empty domain history", async ({ page }) => {
  await page.route("**/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/history", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.goto("/app/v2/");
  await expect(page.getByRole("heading", { level: 1, name: "Mira qué hace una web con tus datos" })).toBeVisible();
  await expect(page.getByText("Qué pasa al solicitarlo")).toBeVisible();
  await expect(page.getByRole("link", { name: "Consultar informes anteriores" })).toHaveCount(0);
  await page.goto("/app/v2/?view=history");
  await expect(page.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar un análisis nuevo" })).toHaveAttribute("href", "/app/v2/");

  await page.getByLabel("Dominio", { exact: true }).fill("example.org");
  await page.getByRole("button", { name: "Buscar informes" }).click();
  await expect(page).toHaveURL(/\/app\/v2\/\?audit-host=example\.org$/u);
  await expect(page.getByRole("heading", { level: 2, name: "Todavía no hay informes de example.org" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Solicitar análisis" })).toHaveAttribute("href", "/app/v2/");

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Todavía no hay informes de example.org" })).toBeVisible();
});

test("walks from the V2 history list to a report and back", async ({ page }) => {
  const reportId = "123e4567-e89b-42d3-a456-426614174200";
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  await page.route("**/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/history", async (route) => {
    await route.fulfill({
      json: [
        { reportId, hostname: "example.org", status: "incomplete", completedAt: "2026-12-19T09:44:00.000Z", score: null, methodology: "previous" },
        { reportId: "123e4567-e89b-42d3-a456-426614174201", hostname: "example.org", status: "complete", completedAt: "2026-12-02T17:10:00.000Z", score: 61, methodology: "previous" },
      ],
    });
  });
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/reports/${reportId}`, async (route) => {
    await route.fulfill({ json: publicAuditReportV2Fixture("incomplete") });
  });

  await page.goto("/app/v2/?audit-host=example.org");
  const list = page.getByRole("list", { name: "Informes de example.org" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Evaluación global: 61 de 100");
  await expect(list).toContainText("Sin nota · no se pudo comprobar lo suficiente");

  await list.getByRole("link", { name: "Informe del 19 dic 2026, 10:44" }).click();
  await expect(page).toHaveURL(`/app/v2/?audit-report=${reportId}&audit-host=example.org`);
  await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();

  await page.getByRole("link", { name: "Volver al historial de example.org" }).click();
  await expect(page).toHaveURL("/app/v2/?audit-host=example.org");
  await expect(page.getByRole("heading", { level: 1, name: "Consulta el historial de una web" })).toBeVisible();
  expect([...hosts]).toEqual([E2E_HOST]);
});

async function mockV2Admission(page: Page, jobId: string): Promise<string[]> {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/api/")) requests.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await page.route("**/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/analysis-requests", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ authorized: true, targetUrl: "https://example.org/" });
    await route.fulfill({ status: 202, contentType: "application/json", body: JSON.stringify({ hostname: "example.org", targetUrl: "https://example.org/", state: "queued", jobId }) });
  });
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/domains/example.org/jobs/${jobId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        jobId, hostname: "example.org", state: "queued", queuedAt: "2026-12-15T10:00:00.000Z", startedAt: null,
        finishedAt: null, progress: null, errorCode: null, failureCategory: null, reportId: null,
      }),
    });
  });
  return requests;
}

test("requests a V2 analysis with the button and lands on its progress view without touching legacy routes", async ({ page }) => {
  const jobId = "11111111-1111-4111-8111-111111111111";
  const requests = await mockV2Admission(page, jobId);

  await page.goto("/app/v2/");
  await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
  await page.getByLabel("Dominio a analizar").fill("example.org");
  await page.getByRole("button", { name: "Auditar" }).click();
  await expect(page).toHaveURL(new RegExp(`/app/v2/\\?audit-job=${jobId}&audit-host=example\\.org$`, "u"));
  await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
  expect(requests.every((entry) => entry.includes("/public-audit-v2/"))).toBe(true);
});

test("requests a V2 analysis by pressing Enter in the domain field after confirming the authorization", async ({ page }) => {
  const jobId = "11111111-1111-4111-8111-111111111111";
  await mockV2Admission(page, jobId);

  await page.goto("/app/v2/");
  await page.getByRole("checkbox", { name: /^Confirmo que soy titular/u }).check();
  await page.getByLabel("Dominio a analizar").fill("example.org");
  await page.getByLabel("Dominio a analizar").press("Enter");
  await expect(page).toHaveURL(new RegExp(`/app/v2/\\?audit-job=${jobId}&audit-host=example\\.org$`, "u"));
  await expect(page.getByRole("heading", { level: 2, name: "Esperando turno" })).toBeVisible();
});

test("requests the analysis of an unscanned URL only after the authorization and an explicit action", async ({
  page,
}) => {
  const targetUrl = "https://demo.example.org/careers?role=pm";
  const requests: string[] = [];
  page.on("request", (request) => {
    requests.push(request.url());
  });
  await page.route("**/domains/demo.example.org/status*", async (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        hostname: "demo.example.org",
        enrollment: "on_demand",
        state: "not_scanned",
        failureCode: null,
        activeJobId: null,
        lastReport: null,
        checkedAt: "2026-11-11T00:00:00.000Z",
      }),
    }),
  );
  await page.route("**/analysis-requests", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ authorized: true, targetUrl });
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ hostname: "demo.example.org", targetUrl, state: "queued", jobId: JOB_ID }),
    });
  });

  await page.goto("/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" })
    .fill(`${targetUrl}#opening`);
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await expect(page.getByRole("heading", { name: "Aún no hay un informe" })).toBeVisible();
  expect(requests.filter((url) => url.endsWith("/analysis-requests"))).toEqual([]);
  await page.getByRole("button", { name: "Solicitar análisis" }).click();
  await expect(page.getByRole("alert")).toHaveText(AUTHORIZATION_MISSING);
  expect(requests.filter((url) => url.endsWith("/analysis-requests"))).toEqual([]);
  await authorizeAndRequest(page);
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("data-phase", "queued");
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("aria-valuetext", /La solicitud está en cola/i);
  const portalOrigin = new URL(page.url()).origin;
  expect(requests.filter((url) => new URL(url).origin !== portalOrigin)).toEqual([]);
});

test(
  "shows aspect progress and the report when a requested analysis finishes",
  async ({ page }, testInfo) => {
  let statusReads = 0;
  let completedResponseServed = false;
  await page.route("**/domains/grumphya.com/history", (route) =>
    route.fulfill({ contentType: "application/json", body: "[]" }),
  );
  await page.route("**/domains/grumphya.com/status*", async (route) => {
    statusReads += 1;
    const state = statusReads >= 2 ? "updating" : "not_scanned";
    const response = {
      hostname: "grumphya.com",
      enrollment: "on_demand",
      state,
      failureCode: null,
      activeJobId: state === "updating" ? JOB_ID : null,
      ...(state === "updating" ? {
        auditProgress: {
          policyVersion: "public-audit-progress-v1",
          aspects: {
            ethics: "running",
            privacy: "pending",
            security: "complete",
            performance: "running",
          },
        },
      } : {}),
      lastReport: null,
      checkedAt: "2026-11-11T00:00:00.000Z",
    };
    const completedResponse = {
      ...response,
      state: "fresh",
      activeJobId: null,
      lastReport: {
        id: "123e4567-e89b-42d3-a456-426614174000",
        hostname: "grumphya.com",
        profileVersion: "domain-v3",
        scannerVersion: "scanner-v1",
        vantage: "same_vps",
        trigger: "requested",
        startedAt: "2026-11-11T00:00:00.000Z",
        completedAt: "2026-11-11T00:01:00.000Z",
        expiresAt: "2026-11-11T01:01:00.000Z",
        verdict: "fail",
        globalAssessment: {
          policyVersion: "mvp-global-v2",
          status: "review",
          score: null,
          legalViolationAccredited: false,
          weights: { ethics: 50, privacy: 50 },
          ethicsCoverage: { assessedCriteria: 4, totalCriteria: 8 },
          privacyCoverage: {
            assessedCriteria: 1,
            unknownCriteria: 0,
            notApplicableCriteria: 4,
            totalCriteria: 5,
          },
        },
        ethicsAssessment: {
          policyVersion: "domain-ethics-v3",
          score: 70,
          assessedCriteria: 4,
          totalCriteria: 8,
          maturity: "preliminary",
          criteria: [
            { id: "dns-integrity", label: "Resolución DNS", status: "unknown", weight: 10 },
            { id: "transport-security", label: "Seguridad del transporte TLS", status: "pass", weight: 25 },
            { id: "http-availability", label: "Respuesta HTTP", status: "unknown", weight: 15 },
            {
              id: "security-headers",
              label: "Cabeceras de seguridad",
              status: "pass",
              weight: 20,
            },
            { id: "third-party-data-use", label: "Transparencia sobre servicios externos", status: "unknown", weight: 10 },
            { id: "initial-cookie-risk", label: "Cookies conocidas en la respuesta inicial", status: "unknown", weight: 10 },
            { id: "tracking", label: "Rastreadores y mapas de calor", status: "fail", weight: 5 },
            { id: "performance", label: "Rendimiento", status: "pass", weight: 5 },
          ],
          reasons: [],
          interpretation:
            "No confirma conexiones ni scripts dinámicos; el rendimiento mide una respuesta inicial.",
        },
        privacyAssessment: {
          policyVersion: "privacy-v1",
          score: 100,
          assessedCriteria: 1,
          unknownCriteria: 0,
          notApplicableCriteria: 4,
          totalCriteria: 5,
          evidence: { cookieNames: [], providers: [], domains: [] },
          criteria: [
            { id: "preference-before-tracking", label: "Actividad no esencial antes de elegir", status: "evaluated", weight: 30, deduction: 0, awarded: 30, confirmedFindings: 0, unknownFindings: 0 },
            { id: "contextual-excess", label: "Exceso y redundancia contextual", status: "not_applicable", weight: 10, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
            { id: "choice-parity", label: "Visibilidad de aceptar y rechazar", status: "not_applicable", weight: 20, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
            { id: "rejection-persistence", label: "Eficacia del rechazo y persistencia", status: "not_applicable", weight: 20, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
            { id: "vendor-controls", label: "Controles de proveedores", status: "not_applicable", weight: 20, deduction: null, awarded: null, confirmedFindings: 0, unknownFindings: 0 },
          ],
        },
        processorTransparencyAssessment: null,
        publicPolicyTransparencyAssessment: null,
        internalAuditState: "complete",
        internalAuditSummary: {
          policyVersion: "internal-audit-public-v1",
          status: "complete",
          observedAt: "2026-11-11T00:00:00.000Z",
          criteria: [
            "infrastructure.tls", "infrastructure.headers", "infrastructure.network",
            "application.dependencies", "application.secrets", "authentication.authorization",
            "quality.e2e", "quality.accessibility", "performance.page_load",
            "privacy.cookies", "privacy.third_parties", "privacy.consent",
            "ethics.transparency", "ai.disclosure",
          ].map((id) => ({
            id,
            status: id === "application.secrets" ? "fail" : id === "ai.disclosure" ? "not_applicable" : "pass",
          })),
        },

        scope: ["/"],
        checks: [
          {
            controlId: "DS-TLS-02",
            status: "pass",
            required: true,
            severity: "high",
            observedAt: "2026-11-11T00:01:00.000Z",
            targetPath: "/",
            method: "TLS",
            summary: "Las versiones antiguas de TLS están desactivadas.",
            limitation: "Prueba la negociación de TLS por versión; no analiza todos los cifrados.",
            evidence: { tls10Accepted: false, tls11Accepted: false, tls12Accepted: true, tls13Accepted: true },
          },
          {
            controlId: "DS-HDR-01",
            status: "pass",
            required: true,
            severity: "high",
            observedAt: "2026-11-11T00:01:00.000Z",
            targetPath: "/",
            method: "GET",
            summary: "La cabecera de seguridad está presente.",
            limitation: "Solo se observó la portada.",
            evidence: { finalScheme: "https", hsts: true, nosniff: true, frameProtection: true, referrerPolicy: true, csp: true },
          },
          {
            controlId: "DS-PRIV-06",
            status: "fail",
            required: true,
            severity: "medium",
            observedAt: "2026-11-11T00:01:00.000Z",
            targetPath: "/",
            method: "GET",
            summary: "Se encontraron referencias a rastreadores conocidos.",
            limitation: "Solo se contaron referencias visibles en el HTML inicial; no se ejecutó JavaScript ni se confirmó ninguna conexión.",
            evidence: { inspected: true, thirdPartyResourceReferences: 2, knownTrackingResourceReferences: 1 },
          },
          {
            controlId: "DS-QUAL-02",
            status: "pass",
            required: true,
            severity: "medium",
            observedAt: "2026-11-11T00:01:00.000Z",
            targetPath: "/",
            method: "GET",
            summary: "La respuesta inicial se completó dentro del umbral provisional.",
            limitation: "Una única respuesta GET desde el VPS; no mide Core Web Vitals, carga de recursos ni experiencia del visitante.",
            evidence: { inspected: true, responseTimeMs: 700, responseBytes: 45000 },
          },
        ],
      },
    };
    const reportReady = statusReads >= 4;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify(reportReady ? completedResponse : response),
    });
    if (reportReady) completedResponseServed = true;
  });
  await page.route("**/analysis-requests", async (route) =>
    route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ hostname: "grumphya.com", targetUrl: "https://grumphya.com/perfil?source=e2e", state: "queued", jobId: JOB_ID }),
    }),
  );

  await page.goto("/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" })
    .fill("https://grumphya.com/perfil?source=e2e");
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await authorizeAndRequest(page);
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("data-phase", "queued");
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("aria-valuetext", /La solicitud está en cola/i);

  await expect.poll(() => statusReads, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const aspectProgress = page.getByRole("list", {
    name: "Progreso de las comprobaciones",
  });
  await expect(aspectProgress).toContainText("Legalidad: en curso");
  await expect(aspectProgress).toContainText("Privacidad: pendiente");
  await expect(aspectProgress).toContainText("Seguridad: comprobado");
  await expect(aspectProgress).toContainText("Rendimiento: en curso");
  await expect.poll(() => completedResponseServed, { timeout: 25_000 }).toBe(true);

  await expect(page.getByRole("heading", { name: "Informe vigente" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Qué significa esta valoración" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "Puntuación global: en revisión" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Legalidad" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Privacidad" })).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Seguridad" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rendimiento" })).toBeVisible();
  const categoryButtons = page.getByRole("button", { name: "Ver detalle" });
  await expect(categoryButtons).toHaveCount(4);
  await expect(categoryButtons.first()).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#report-category-details-ethics")).toHaveCount(0);
  await categoryButtons.nth(2).click();
  const securityDialog = page.getByRole("dialog", { name: "Seguridad" });
  await expect(securityDialog).toBeVisible();
  expect(await securityDialog.evaluate((element) => element.closest(".ds-portal__report-category"))).toBeNull();
  expect((await securityDialog.boundingBox())?.width ?? 0).toBeGreaterThan(400);
  await expect(
    securityDialog.locator('.ds-portal__ethics-criteria li[data-status="pass"] > span').first(),
  ).toHaveText("Configuración observada: correcta para esta comprobación.");
  await expect(
    securityDialog.locator('.ds-portal__ethics-criteria li[data-status="unknown"] > span').first(),
  ).toHaveText("Sin datos");
  await expect(securityDialog.getByText("La web protege los datos que envía el usuario")).toBeVisible();
  await expect(page.locator(".ds-portal__score-ring")).toHaveAttribute("data-score-band", "unknown");
  await expect(page.locator('.ds-portal__category-score-ring[data-score-band="low"]')).toHaveCount(1);
  await expect(page.locator('.ds-portal__category-score-ring[data-score-band="excellent"]')).toHaveCount(3);
  await expect(page.locator(".ds-portal__category-score-ring-value").first()).toHaveCSS(
    "fill",
    "rgb(32, 35, 34)",
  );
  // La línea de estado bajo el título de la tarjeta usa el texto atenuado (lámina T9g).
  await expect(page.locator(".ds-portal__category-heading strong").first()).toHaveCSS(
    "color",
    "rgb(90, 94, 91)",
  );
  const technicalEvidenceSections = page.locator(".ds-portal__technical-details summary");
  await expect(technicalEvidenceSections).toHaveCount(1);
  await technicalEvidenceSections.first().click({ force: true });
  await expect(page.getByText("TLS 1.0 aceptado (versión obsoleta)", { exact: true })).toBeVisible();
  await expect(page.getByText("TLS 1.1 aceptado (versión obsoleta)", { exact: true })).toBeVisible();
  await expect(page.getByText("TLS 1.2 aceptado", { exact: true })).toBeVisible();
  await expect(page.getByText("TLS 1.3 aceptado", { exact: true })).toBeVisible();
  await expect(page.getByText("Política que restringe contenido cargado (CSP)")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle" }).click();
  await categoryButtons.nth(0).click();
  await expect(page.getByRole("dialog", { name: "Legalidad" })).toBeVisible();
  await expect(
    page.locator('.ds-portal__category-modal .ds-portal__ethics-criteria li[data-status="fail"] > span').first(),
  ).toHaveText("Problema detectado");
  await page.locator(".ds-portal__technical-details summary").click({ force: true });
  await expect(page.getByText("Referencias a rastreadores conocidos").first()).toBeVisible();
  await expect(page.getByText(/Comprobación:/i).first()).toBeVisible();
  await expect(page.getByText(/Qué implica:/i).first()).toBeVisible();
  await expect(page.getByText(/qué revisar:/i)).toHaveCount(0);
  await expect(page.getByText(/El navegador inició solicitudes a servicios de seguimiento conocidos/i))
    .toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle" }).click();
  await categoryButtons.nth(3).click();
  await expect(page.getByRole("dialog", { name: "Rendimiento" })).toBeVisible();
  await page.locator(".ds-portal__technical-details summary").click({ force: true });
  await expect(page.getByText("Tiempo de respuesta inicial")).toBeVisible();
  await expect(page.getByText("45.000 bytes")).toBeVisible();
  await expect(page.getByText(/Comprobación:/i).first()).toBeVisible();
  await expect(page.getByText(/Qué implica:/i).first()).toBeVisible();
  await expect(page.locator(".ds-portal__report-takeaway")).toBeVisible();
  await expect(page.getByText("Hay controles con observación técnica")).toBeVisible();
  await page.getByRole("button", { name: "Cerrar detalle" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const internalAudit = page.getByRole("region", { name: "Lo que ocurre dentro de Grumphya" });
  await expect(internalAudit).toBeVisible();
  await expect(internalAudit.locator("li")).toHaveCount(14);
  await expect(internalAudit.getByRole("heading", { name: "Conexión y protección" })).toBeVisible();
  await expect(internalAudit.getByRole("heading", { name: "Datos e información" })).toBeVisible();
  await expect(internalAudit.getByText("Atención")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("grumphya-internal-audit-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileHorizontalPadding = await page.locator(".ds-portal__result").evaluate((element) => ({
    left: getComputedStyle(element).paddingLeft,
    right: getComputedStyle(element).paddingRight,
    width: getComputedStyle(element).width,
  }));
  expect(mobileHorizontalPadding).toMatchObject({ left: "10px", right: "10px" });
  await expect(page.locator(".ds-portal__ethics")).toHaveCSS("padding-left", "10px");
  await expect(page.locator(".ds-portal__ethics")).toHaveCSS("padding-right", "10px");
  },
);

test("stops polling and reports an admission mismatch when no scan job appears", async ({
  page,
}) => {
  let statusReads = 0;
  await page.route("**/domains/stuck.example.org/status*", async (route) => {
    statusReads += 1;
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        hostname: "stuck.example.org",
        enrollment: "on_demand",
        state: "not_scanned",
        failureCode: null,
        activeJobId: null,
        lastReport: null,
        checkedAt: "2026-11-11T00:00:00.000Z",
      }),
    });
  });
  await page.route("**/analysis-requests", async (route) =>
    route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ hostname: "stuck.example.org", targetUrl: "https://stuck.example.org/", state: "queued", jobId: JOB_ID }),
    }),
  );

  await page.goto("/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" }).fill("https://stuck.example.org/");
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await authorizeAndRequest(page);

  await expect(
    page.getByRole("alert").filter({ hasText: /no muestra ningún trabajo activo/i }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Volver a solicitar análisis" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Aún no hay un informe" })).toBeVisible();
  expect(statusReads).toBe(2);
});

test("retry submits another analysis request without reloading", async ({ page }) => {
  let analysisRequests = 0;
  let statusReads = 0;
  await page.route("**/domains/retry.example.org/status*", async (route) => {
    statusReads += 1;
    const isRetryAdmitted = statusReads >= 3;
    return route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        hostname: "retry.example.org",
        enrollment: "on_demand",
        state: isRetryAdmitted ? "updating" : "not_scanned",
        failureCode: null,
        activeJobId: isRetryAdmitted ? JOB_ID : null,
        ...(isRetryAdmitted ? {
          auditProgress: {
            policyVersion: "public-audit-progress-v1",
            aspects: { ethics: "running", privacy: "pending", security: "pending", performance: "pending" },
          },
        } : {}),
        lastReport: null,
        checkedAt: "2026-11-27T00:00:00.000Z",
      }),
    });
  });
  await page.route("**/analysis-requests", async (route) => {
    analysisRequests += 1;
    expect(route.request().postDataJSON()).toEqual({
      authorized: true,
      targetUrl: "https://retry.example.org/",
    });
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({
        hostname: "retry.example.org",
        targetUrl: "https://retry.example.org/",
        state: "queued",
        jobId: JOB_ID,
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" }).fill(
    "https://retry.example.org/",
  );
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await authorizeAndRequest(page);
  const retry = page.getByRole("button", { name: "Volver a solicitar análisis" });
  await expect(retry).toBeVisible({ timeout: 15_000 });
  await expect(retry).toHaveCSS("background-color", "rgb(0, 100, 95)");
  await expect(retry).toHaveCSS("border-radius", "20px");
  expect(analysisRequests).toBe(1);
  const pageUrlBeforeRetry = page.url();

  await retry.click();
  await expect.poll(() => analysisRequests).toBe(2);
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("data-phase", "queued");
  await expect(page.getByRole("list", { name: "Progreso de las comprobaciones" }))
    .toContainText("Legalidad: en curso", { timeout: 10_000 });
  await expect(retry).toHaveCount(0);
  expect(page.url()).toBe(pageUrlBeforeRetry);
  expect(statusReads).toBeGreaterThanOrEqual(3);
});

test("ignores a late analysis response after the user changes the URL", async ({ page }) => {
  const secondJobId = "223e4567-e89b-42d3-a456-426614174000";
  let releaseFirstRequest: (() => void) | undefined;
  let firstRequestStarted = false;
  const pollJobIds: string[] = [];

  await page.route("**/domains/*.example.org/status*", async (route) => {
    const url = new URL(route.request().url());
    const hostname = url.pathname.split("/").at(-2);
    const jobId = url.searchParams.get("jobId");
    if (jobId) pollJobIds.push(jobId);
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        hostname,
        enrollment: "on_demand",
        state: jobId ? "updating" : "not_scanned",
        failureCode: null,
        activeJobId: jobId,
        ...(jobId ? {
          auditProgress: {
            policyVersion: "public-audit-progress-v1",
            aspects: { ethics: "running", privacy: "pending", security: "pending", performance: "pending" },
          },
        } : {}),
        lastReport: null,
        checkedAt: "2026-11-11T00:00:00.000Z",
      }),
    });
  });
  await page.route("**/analysis-requests", async (route) => {
    const { targetUrl } = route.request().postDataJSON() as { targetUrl: string };
    if (targetUrl === "https://first.example.org/") {
      firstRequestStarted = true;
      await new Promise<void>((resolve) => { releaseFirstRequest = resolve; });
      await route.fulfill({
        status: 202,
        contentType: "application/json",
        body: JSON.stringify({ hostname: "first.example.org", targetUrl, state: "queued", jobId: JOB_ID }),
      });
      return;
    }
    await route.fulfill({
      status: 202,
      contentType: "application/json",
      body: JSON.stringify({ hostname: "second.example.org", targetUrl, state: "queued", jobId: secondJobId }),
    });
  });

  await page.goto("/");
  const input = page.getByRole("textbox", { name: "URL HTTPS que quieres auditar" });
  await input.fill("https://first.example.org/");
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await authorizeAndRequest(page);
  await expect.poll(() => firstRequestStarted).toBe(true);

  await input.fill("https://second.example.org/");
  await page.getByRole("button", { name: "Consultar informe" }).click();
  await authorizeAndRequest(page);
  await expect(page.getByRole("progressbar", { name: "Progreso del análisis" }))
    .toHaveAttribute("data-phase", "queued");
  releaseFirstRequest?.();
  await expect.poll(() => pollJobIds.length, { timeout: 10_000 }).toBeGreaterThan(0);
  expect(pollJobIds).toContain(secondJobId);
  expect(pollJobIds).not.toContain(JOB_ID);
});

test("shows the V2 report with one header, one footer, one h1 and no section anchors", async ({ page }) => {
  const reportId = "123e4567-e89b-42d3-a456-426614174200";
  const hosts = new Set<string>();
  page.on("request", (request) => hosts.add(new URL(request.url()).host));
  await page.route(`**/api/desarrollo-seguro/v1/public-audit-v2/reports/${reportId}`, async (route) => {
    await route.fulfill({ json: publicAuditReportV2Fixture("grave-cap") });
  });
  await page.goto(`/app/v2/?audit-report=${reportId}&audit-host=example.org`);
  await expect(page.getByRole("heading", { level: 1, name: "example.org" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^Evaluación global: \d+ de 100$/u })).toBeVisible();
  await expect(page.getByRole("banner")).toHaveCount(1);
  await expect(page.getByRole("contentinfo")).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Secciones del informe" })).toHaveCount(0);
  await expect(page.locator(".ds-audit-report a[href^='#']")).toHaveCount(0);
  expect([...hosts]).toEqual([E2E_HOST]);
});
